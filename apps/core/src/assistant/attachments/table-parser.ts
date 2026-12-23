import { unzipSync } from "fflate";
import { fileError } from "../../files/validation.js";
import {
  decodeXmlEntities,
  MAX_CELL_CHARS,
  MAX_TABLE_COLS,
  MAX_TABLE_ROWS,
  MAX_TABLE_SHEETS,
  MAX_ZIP_UNCOMPRESSED_BYTES,
  type AttachmentMeta,
  type ParsedTableData,
  type ParsedTableSheet,
  type TableCellValue,
} from "./limits.js";

const NUMERIC_CELL_RE = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/;

function normalizeCellValue(raw: string | undefined): TableCellValue {
  if (raw === undefined) {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  const clipped =
    trimmed.length > MAX_CELL_CHARS
      ? trimmed.slice(0, MAX_CELL_CHARS)
      : trimmed;
  if (clipped === "true" || clipped === "TRUE") {
    return true;
  }
  if (clipped === "false" || clipped === "FALSE") {
    return false;
  }
  if (clipped.length <= 15 && NUMERIC_CELL_RE.test(clipped)) {
    const parsed = Number(clipped);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return clipped;
}

function normalizeColumns(headerRow: string[]): string[] {
  const limited = headerRow.slice(0, MAX_TABLE_COLS);
  const seen = new Map<string, number>();
  return limited.map((raw, index) => {
    const base =
      raw.trim().replace(/\s+/g, " ").slice(0, 80) || `col_${index + 1}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base}_${count + 1}`;
  });
}

function detectCsvDelimiter(sample: string): "," | ";" | "\t" {
  const lines = sample
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 10);
  if (!lines.length) {
    return ",";
  }
  const candidates: ("," | ";" | "\t")[] = [",", ";", "\t"];
  let best: "," | ";" | "\t" = ",";
  let bestScore = -1;
  for (const delimiter of candidates) {
    const counts = lines.map((line) => {
      let inQuotes = false;
      let count = 0;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (inQuotes && line[i + 1] === '"') {
            i++;
          } else {
            inQuotes = !inQuotes;
          }
        } else if (ch === delimiter && !inQuotes) {
          count++;
        }
      }
      return count;
    });
    const minCount = Math.min(...counts);
    const maxCount = Math.max(...counts);
    if (maxCount === 0) {
      continue;
    }
    const consistency = minCount === maxCount ? 10 : 1;
    const score = minCount * consistency + counts[0];
    if (score > bestScore) {
      bestScore = score;
      best = delimiter;
    }
  }
  return best;
}

function parseDelimitedRecords(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      if (field === "") {
        inQuotes = true;
      } else {
        field += ch;
      }
    } else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") {
        i++;
      }
      row.push(field);
      field = "";
      if (row.some((cell) => cell.trim() !== "")) {
        rows.push(row);
      }
      row = [];
    } else {
      field += ch;
    }
  }
  row.push(field);
  if (row.some((cell) => cell.trim() !== "")) {
    rows.push(row);
  }
  return rows;
}

function buildTableSheet(name: string, rawRows: string[][]): ParsedTableSheet {
  if (!rawRows.length) {
    return { name, columns: [], rows: [], totalRows: 0, truncated: false };
  }
  const columns = normalizeColumns(rawRows[0]);
  const dataRows = rawRows.slice(1);
  const truncated =
    dataRows.length > MAX_TABLE_ROWS || rawRows[0].length > MAX_TABLE_COLS;
  const rows = dataRows
    .slice(0, MAX_TABLE_ROWS)
    .map((entry) =>
      columns.map((_, colIndex) => normalizeCellValue(entry[colIndex])),
    );
  return {
    name,
    columns,
    rows,
    totalRows: dataRows.length,
    truncated,
  };
}

export function formatTablePreview(structured: ParsedTableData): string {
  const lines: string[] = [];
  for (const sheet of structured.sheets.slice(0, 3)) {
    lines.push(
      `Sheet "${sheet.name}" (${sheet.totalRows} rows${sheet.truncated ? ", truncated" : ""}):`,
    );
    if (!sheet.columns.length) {
      lines.push("(empty sheet)");
      continue;
    }
    lines.push(`Columns: ${sheet.columns.join(", ")}`);
    const previewRows = sheet.rows.slice(0, 8);
    for (const [index, row] of previewRows.entries()) {
      const cells = row.map((cell) =>
        cell === null ? "" : String(cell).replace(/\s+/g, " ").slice(0, 80),
      );
      lines.push(`Row ${index + 1}: ${cells.join(" | ")}`);
    }
    if (sheet.totalRows > previewRows.length) {
      lines.push(
        `... (${sheet.totalRows - previewRows.length} more rows available via query_attachment_rows / aggregate_attachment)`,
      );
    }
  }
  return lines.join("\n");
}

function tableMeta(structured: ParsedTableData): AttachmentMeta {
  const first = structured.sheets[0];
  return {
    sheetCount: structured.sheets.length,
    rowCount: structured.sheets.reduce(
      (sum, sheet) => sum + sheet.totalRows,
      0,
    ),
    columns: first?.columns.slice(0, 30) ?? [],
    truncated: structured.sheets.some((sheet) => sheet.truncated),
  };
}

export function parseCsvBuffer(
  buffer: Buffer,
  forceTab = false,
): { structured: ParsedTableData; previewText: string; meta: AttachmentMeta } {
  if (buffer.includes(0)) {
    throw fileError("Файл содержит двоичные данные и не является CSV/TSV", 400);
  }
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    throw fileError("Ожидается текстовый файл в кодировке UTF-8", 400);
  }
  if (text.startsWith("\uFEFF")) {
    text = text.slice(1);
  }
  let delimiter: string = forceTab ? "\t" : ",";
  if (!forceTab) {
    const sepMatch = /^sep=([,;\t])\r?\n/i.exec(text);
    if (sepMatch) {
      delimiter = sepMatch[1];
      text = text.slice(sepMatch[0].length);
    } else {
      delimiter = detectCsvDelimiter(text.slice(0, 16_384));
    }
  }
  const rawRows = parseDelimitedRecords(text, delimiter);
  const sheet = buildTableSheet("Sheet1", rawRows);
  const structured: ParsedTableData = { sheets: [sheet] };
  return {
    structured,
    previewText: formatTablePreview(structured),
    meta: tableMeta(structured),
  };
}

function xmlAttr(tag: string, name: string): string | null {
  const re = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`);
  const match = re.exec(tag);
  return match ? decodeXmlEntities(match[1] ?? match[2] ?? "") : null;
}

function columnLettersToIndex(letters: string): number {
  let index = 0;
  for (let i = 0; i < letters.length; i++) {
    index = index * 26 + (letters.charCodeAt(i) - 64);
  }
  return index - 1;
}

function normalizeZipPath(target: string): string {
  const clean = target.replace(/^\/+/, "");
  const joined = clean.startsWith("xl/") ? clean : `xl/${clean}`;
  const parts: string[] = [];
  for (const segment of joined.split("/")) {
    if (!segment || segment === ".") {
      continue;
    }
    if (segment === "..") {
      parts.pop();
    } else {
      parts.push(segment);
    }
  }
  return parts.join("/");
}

function parseSharedStrings(xml: string): string[] {
  const strings: string[] = [];
  const siRe = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let siMatch: RegExpExecArray | null;
  while ((siMatch = siRe.exec(xml)) !== null) {
    const parts: string[] = [];
    const tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
    let tMatch: RegExpExecArray | null;
    while ((tMatch = tRe.exec(siMatch[1])) !== null) {
      parts.push(decodeXmlEntities(tMatch[1]));
    }
    strings.push(parts.join(""));
  }
  return strings;
}

function parseWorksheetRows(xml: string, sharedStrings: string[]): string[][] {
  const rows: string[][] = [];
  const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  let rowMatch: RegExpExecArray | null;
  while ((rowMatch = rowRe.exec(xml)) !== null) {
    const rowValues: string[] = [];
    let fallbackCol = 0;
    const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellRe.exec(rowMatch[1])) !== null) {
      const attrs = cellMatch[1];
      const body = cellMatch[2] ?? "";
      const ref = xmlAttr(attrs, "r");
      const type = xmlAttr(attrs, "t") ?? "";
      const colMatch = ref ? /^([A-Z]+)\d+$/i.exec(ref) : null;
      const colIndex = colMatch
        ? columnLettersToIndex(colMatch[1].toUpperCase())
        : fallbackCol;
      fallbackCol = colIndex + 1;
      if (colIndex < 0 || colIndex >= MAX_TABLE_COLS) {
        continue;
      }

      let value = "";
      if (type === "inlineStr") {
        const tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
        const chunks: string[] = [];
        let tMatch: RegExpExecArray | null;
        while ((tMatch = tRe.exec(body)) !== null) {
          chunks.push(decodeXmlEntities(tMatch[1]));
        }
        value = chunks.join("");
      } else {
        const vMatch = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body);
        const raw = vMatch ? decodeXmlEntities(vMatch[1]) : "";
        if (type === "s") {
          const idx = Number.parseInt(raw, 10);
          value =
            Number.isInteger(idx) && idx >= 0 && idx < sharedStrings.length
              ? sharedStrings[idx]
              : "";
        } else if (type === "b") {
          value = raw === "1" ? "true" : raw === "0" ? "false" : raw;
        } else {
          value = raw;
        }
      }
      while (rowValues.length < colIndex) {
        rowValues.push("");
      }
      rowValues[colIndex] = value;
    }
    if (rowValues.some((cell) => cell.trim() !== "")) {
      rows.push(rowValues);
    }
  }
  return rows;
}

export function parseXlsxBuffer(buffer: Buffer): {
  structured: ParsedTableData;
  previewText: string;
  meta: AttachmentMeta;
} {
  if (
    buffer.length < 4 ||
    buffer[0] !== 0x50 ||
    buffer[1] !== 0x4b ||
    buffer[2] !== 0x03 ||
    buffer[3] !== 0x04
  ) {
    throw fileError("Файл не является корректным XLSX-архивом", 400);
  }
  let declaredBytes = 0;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(new Uint8Array(buffer), {
      filter(entry) {
        const lower = entry.name.toLowerCase();
        const needed =
          lower === "xl/workbook.xml" ||
          lower === "xl/_rels/workbook.xml.rels" ||
          lower === "xl/sharedstrings.xml" ||
          (lower.startsWith("xl/worksheets/") && lower.endsWith(".xml"));
        if (!needed) {
          return false;
        }
        declaredBytes += entry.originalSize;
        if (
          entry.originalSize > MAX_ZIP_UNCOMPRESSED_BYTES ||
          declaredBytes > MAX_ZIP_UNCOMPRESSED_BYTES
        ) {
          throw fileError(
            "XLSX-файл слишком велик после распаковки (лимит 24 МБ)",
            400,
          );
        }
        return true;
      },
    });
  } catch (error) {
    if (error && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    throw fileError("Не удалось прочитать XLSX-файл", 400);
  }
  let actualBytes = 0;
  for (const data of Object.values(files)) {
    actualBytes += data.byteLength;
    if (actualBytes > MAX_ZIP_UNCOMPRESSED_BYTES) {
      throw fileError(
        "XLSX-файл слишком велик после распаковки (лимит 24 МБ)",
        400,
      );
    }
  }

  const byLower = new Map<string, Uint8Array>();
  for (const [name, data] of Object.entries(files)) {
    byLower.set(name.toLowerCase(), data);
  }
  const decoder = new TextDecoder("utf-8");
  const workbookData = byLower.get("xl/workbook.xml");
  if (!workbookData) {
    throw fileError("XLSX-файл не содержит книгу (xl/workbook.xml)", 400);
  }
  const workbookXml = decoder.decode(workbookData);
  const relsData = byLower.get("xl/_rels/workbook.xml.rels");
  const relsXml = relsData ? decoder.decode(relsData) : "";
  const relMap = new Map<string, string>();
  const relRe = /<Relationship\b([^>]*?)\/?>/g;
  let relMatch: RegExpExecArray | null;
  while ((relMatch = relRe.exec(relsXml)) !== null) {
    const id = xmlAttr(relMatch[1], "Id");
    const target = xmlAttr(relMatch[1], "Target");
    if (id && target) {
      relMap.set(id, normalizeZipPath(target).toLowerCase());
    }
  }

  const sharedStringsData = byLower.get("xl/sharedstrings.xml");
  const sharedStrings = sharedStringsData
    ? parseSharedStrings(decoder.decode(sharedStringsData))
    : [];

  const sheetSpecs: { name: string; path: string }[] = [];
  const sheetRe = /<sheet\b([^>]*?)\/?>/g;
  let sheetMatch: RegExpExecArray | null;
  while ((sheetMatch = sheetRe.exec(workbookXml)) !== null) {
    const name =
      xmlAttr(sheetMatch[1], "name") || `Sheet${sheetSpecs.length + 1}`;
    const rid = xmlAttr(sheetMatch[1], "r:id") || xmlAttr(sheetMatch[1], "id");
    const resolved =
      (rid && relMap.get(rid)) ||
      `xl/worksheets/sheet${sheetSpecs.length + 1}.xml`;
    sheetSpecs.push({ name: name.slice(0, 80), path: resolved });
  }

  const sheets: ParsedTableSheet[] = [];
  for (const spec of sheetSpecs.slice(0, MAX_TABLE_SHEETS)) {
    const sheetData = byLower.get(spec.path);
    if (!sheetData) {
      continue;
    }
    const rawRows = parseWorksheetRows(
      decoder.decode(sheetData),
      sharedStrings,
    );
    sheets.push(buildTableSheet(spec.name, rawRows));
  }
  if (!sheets.length) {
    throw fileError("В XLSX-файле не найдено читаемых листов", 400);
  }
  const structured: ParsedTableData = { sheets };
  return {
    structured,
    previewText: formatTablePreview(structured),
    meta: {
      ...tableMeta(structured),
      ...(sheetSpecs.length > MAX_TABLE_SHEETS ? { truncated: true } : {}),
    },
  };
}
