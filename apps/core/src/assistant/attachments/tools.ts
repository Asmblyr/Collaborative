import type { Knex } from "knex";
import type { ToolDefinition } from "../../tools/tool-definitions.js";
import { parseId } from "../../policies/validation.js";
import { InputError, objectInput } from "../../shared/input.js";
import type {
  AssistantAttachmentRow,
  ParsedTableSheet,
  TableCellValue,
} from "./limits.js";
import { loadOwnedAttachment } from "./service.js";

const FILTER_OPS = [
  "eq",
  "neq",
  "contains",
  "gt",
  "gte",
  "lt",
  "lte",
  "empty",
  "not_empty",
] as const;

type FilterOp = (typeof FILTER_OPS)[number];

const METRIC_OPS = [
  "count",
  "count_distinct",
  "sum",
  "avg",
  "min",
  "max",
] as const;

type MetricOp = (typeof METRIC_OPS)[number];

interface RowFilter {
  column: string;
  op: FilterOp;
  value: string | number | boolean | null;
}

interface AggregateMetric {
  op: MetricOp;
  column: string | null;
  alias: string | null;
}

const filterItemSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    column: { type: "string", minLength: 1, maxLength: 80 },
    op: { type: "string", enum: [...FILTER_OPS] },
    value: { type: ["string", "number", "boolean", "null"] },
  },
  required: ["column", "op", "value"],
};

export const attachmentToolDefinitions: ToolDefinition[] = [
  {
    name: "inspect_attachment",
    description:
      "Inspect a file attached in this conversation by attachmentId. For tables (CSV/TSV/XLSX), returns sheet names, columns, row count, and sample rows starting at offset. For documents (PDF/DOCX/TXT/JSON/YAML/MD), returns a text slice starting at character offset.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        attachmentId: { type: "string", minLength: 1, maxLength: 64 },
        sheet: {
          type: ["string", "null"],
          maxLength: 80,
          description: "Sheet name for tables, or null for the first sheet.",
        },
        offset: {
          type: ["integer", "null"],
          minimum: 0,
          description:
            "Row offset for tables or character offset for documents (null = 0).",
        },
        limit: {
          type: ["integer", "null"],
          minimum: 1,
          maximum: 16000,
          description:
            "Row count for tables (max 20) or character count for documents (default 8000, max 16000).",
        },
      },
      required: ["attachmentId", "sheet", "offset", "limit"],
    },
  },
  {
    name: "query_attachment_rows",
    description:
      "Filter, search, sort, and paginate rows in an attached table (CSV/TSV/XLSX) belonging to this conversation. Returns up to 50 matching rows.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        attachmentId: { type: "string", minLength: 1, maxLength: 64 },
        sheet: { type: ["string", "null"], maxLength: 80 },
        search: {
          type: ["string", "null"],
          maxLength: 200,
          description:
            "Case-insensitive text search across all columns, or null.",
        },
        filters: {
          type: ["array", "null"],
          maxItems: 12,
          items: filterItemSchema,
        },
        columns: {
          type: ["array", "null"],
          maxItems: 40,
          items: { type: "string", minLength: 1, maxLength: 80 },
        },
        sortBy: { type: ["string", "null"], maxLength: 80 },
        direction: { type: ["string", "null"], enum: ["asc", "desc", null] },
        offset: { type: ["integer", "null"], minimum: 0 },
        limit: { type: ["integer", "null"], minimum: 1, maximum: 50 },
      },
      required: [
        "attachmentId",
        "sheet",
        "search",
        "filters",
        "columns",
        "sortBy",
        "direction",
        "offset",
        "limit",
      ],
    },
  },
  {
    name: "aggregate_attachment",
    description:
      "Compute exact aggregations (count, count_distinct, sum, avg, min, max) over all parsed rows of an attached table (CSV/TSV/XLSX), with optional filters and groupBy columns.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        attachmentId: { type: "string", minLength: 1, maxLength: 64 },
        sheet: { type: ["string", "null"], maxLength: 80 },
        search: { type: ["string", "null"], maxLength: 200 },
        filters: {
          type: ["array", "null"],
          maxItems: 12,
          items: filterItemSchema,
        },
        groupBy: {
          type: ["array", "null"],
          maxItems: 5,
          items: { type: "string", minLength: 1, maxLength: 80 },
        },
        metrics: {
          type: "array",
          minItems: 1,
          maxItems: 10,
          items: {
            type: "object",
            additionalProperties: false,
            properties: {
              op: { type: "string", enum: [...METRIC_OPS] },
              column: { type: ["string", "null"], maxLength: 80 },
              alias: { type: ["string", "null"], maxLength: 80 },
            },
            required: ["op", "column", "alias"],
          },
        },
        sortBy: { type: ["string", "null"], maxLength: 80 },
        direction: { type: ["string", "null"], enum: ["asc", "desc", null] },
        limit: { type: ["integer", "null"], minimum: 1, maximum: 100 },
      },
      required: [
        "attachmentId",
        "sheet",
        "search",
        "filters",
        "groupBy",
        "metrics",
        "sortBy",
        "direction",
        "limit",
      ],
    },
  },
];

export const attachmentToolNames = new Set(
  attachmentToolDefinitions.map((tool) => tool.name),
);

function selectSheet(
  row: AssistantAttachmentRow,
  sheetName: string | null,
): ParsedTableSheet {
  if (row.kind !== "table" || !row.structured_data?.sheets?.length) {
    throw new InputError("Attachment is not a parsed table");
  }
  if (!sheetName) {
    return row.structured_data.sheets[0];
  }
  const found = row.structured_data.sheets.find(
    (sheet) => sheet.name.toLowerCase() === sheetName.toLowerCase(),
  );
  if (!found) {
    const names = row.structured_data.sheets
      .map((sheet) => sheet.name)
      .join(", ");
    throw new InputError(
      `Unknown sheet "${sheetName}". Available sheets: ${names}`,
    );
  }
  return found;
}

function columnIndex(sheet: ParsedTableSheet, name: string): number {
  const exact = sheet.columns.indexOf(name);
  if (exact >= 0) {
    return exact;
  }
  const lower = name.toLowerCase();
  const ci = sheet.columns.findIndex((col) => col.toLowerCase() === lower);
  if (ci >= 0) {
    return ci;
  }
  throw new InputError(
    `Unknown column "${name}". Available columns: ${sheet.columns.join(", ")}`,
  );
}

function toNumber(value: TableCellValue): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string") {
    const cleaned = value.trim().replace(/\s+/g, "").replace(",", ".");
    if (!cleaned) {
      return null;
    }
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function compareCells(a: TableCellValue, b: TableCellValue): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  const numA = toNumber(a);
  const numB = toNumber(b);
  if (numA !== null && numB !== null) {
    return numA - numB;
  }
  return String(a).localeCompare(String(b), undefined, {
    numeric: true,
    sensitivity: "base",
  });
}

function matchesFilter(cell: TableCellValue, filter: RowFilter): boolean {
  if (filter.op === "empty") {
    return cell === null || String(cell).trim() === "";
  }
  if (filter.op === "not_empty") {
    return cell !== null && String(cell).trim() !== "";
  }
  if (cell === null) {
    return filter.op === "neq" && filter.value !== null;
  }
  if (filter.op === "contains") {
    const needle = String(filter.value ?? "").toLowerCase();
    return String(cell).toLowerCase().includes(needle);
  }
  if (filter.op === "eq" || filter.op === "neq") {
    const equal =
      typeof cell === "number" && typeof filter.value === "number"
        ? cell === filter.value
        : String(cell).toLowerCase() ===
          String(filter.value ?? "").toLowerCase();
    return filter.op === "eq" ? equal : !equal;
  }
  const cmp = compareCells(cell, filter.value);
  if (filter.op === "gt") return cmp > 0;
  if (filter.op === "gte") return cmp >= 0;
  if (filter.op === "lt") return cmp < 0;
  return cmp <= 0;
}

function parseFilters(raw: unknown): RowFilter[] {
  if (raw === null || raw === undefined) {
    return [];
  }
  if (!Array.isArray(raw) || raw.length > 12) {
    throw new InputError("Expected up to 12 filter conditions");
  }
  return raw.map((item) => {
    const obj = objectInput(item, ["column", "op", "value"]);
    if (typeof obj.column !== "string" || !obj.column.trim()) {
      throw new InputError("Filter column is required");
    }
    if (
      typeof obj.op !== "string" ||
      !(FILTER_OPS as readonly string[]).includes(obj.op)
    ) {
      throw new InputError("Invalid filter operator");
    }
    const val = obj.value ?? null;
    if (
      val !== null &&
      typeof val !== "string" &&
      typeof val !== "number" &&
      typeof val !== "boolean"
    ) {
      throw new InputError(
        "Filter value must be string, number, boolean or null",
      );
    }
    return {
      column: obj.column.trim(),
      op: obj.op as FilterOp,
      value: val,
    };
  });
}

function filterSheetRows(
  sheet: ParsedTableSheet,
  search: string | null,
  filters: RowFilter[],
): TableCellValue[][] {
  const indexedFilters = filters.map((filter) => ({
    index: columnIndex(sheet, filter.column),
    filter,
  }));
  const needle = search?.trim().toLowerCase() ?? "";
  return sheet.rows.filter((row) => {
    if (
      needle &&
      !row.some(
        (cell) => cell !== null && String(cell).toLowerCase().includes(needle),
      )
    ) {
      return false;
    }
    for (const { index, filter } of indexedFilters) {
      if (!matchesFilter(row[index] ?? null, filter)) {
        return false;
      }
    }
    return true;
  });
}

function rowToRecord(
  columns: string[],
  indices: number[],
  row: TableCellValue[],
): Record<string, TableCellValue> {
  const record: Record<string, TableCellValue> = {};
  for (const idx of indices) {
    record[columns[idx]] = row[idx] ?? null;
  }
  return record;
}

export function executeInspectAttachment(
  row: AssistantAttachmentRow,
  args: Record<string, unknown>,
): object {
  const sheetArg =
    typeof args.sheet === "string" && args.sheet.trim()
      ? args.sheet.trim()
      : null;
  const offset =
    typeof args.offset === "number" &&
    Number.isInteger(args.offset) &&
    args.offset >= 0
      ? args.offset
      : 0;
  const limitArg =
    typeof args.limit === "number" &&
    Number.isInteger(args.limit) &&
    args.limit >= 1
      ? args.limit
      : null;

  if (row.kind === "image") {
    return {
      attachmentId: row.id,
      filename: row.filename,
      kind: row.kind,
      mimeType: row.mime_type,
      size: Number(row.size),
      note: "Image attachments are sent visually in the turn they are uploaded.",
    };
  }

  if (row.kind === "table") {
    const sheet = selectSheet(row, sheetArg);
    const limit = Math.min(limitArg ?? 15, 20);
    const slice = sheet.rows.slice(offset, offset + limit);
    const indices = sheet.columns.map((_, idx) => idx);
    return {
      attachmentId: row.id,
      filename: row.filename,
      kind: row.kind,
      sheets: row.structured_data!.sheets.map((entry) => ({
        name: entry.name,
        totalRows: entry.totalRows,
        columnsCount: entry.columns.length,
        truncated: entry.truncated,
      })),
      sheet: sheet.name,
      columns: sheet.columns,
      totalRows: sheet.totalRows,
      parsedRows: sheet.rows.length,
      truncated: sheet.truncated,
      offset,
      hasMore: offset + slice.length < sheet.rows.length,
      rows: slice.map((entry) => rowToRecord(sheet.columns, indices, entry)),
    };
  }

  const text = row.extracted_text ?? "";
  const limit = Math.min(limitArg ?? 8000, 16000);
  const chunk = text.slice(offset, offset + limit);
  return {
    attachmentId: row.id,
    filename: row.filename,
    kind: row.kind,
    mimeType: row.mime_type,
    ...(row.meta?.pageCount !== undefined
      ? { pageCount: row.meta.pageCount }
      : {}),
    totalChars: text.length,
    extractionTruncated: Boolean(row.meta?.truncated),
    offset,
    returnedChars: chunk.length,
    hasMore: offset + chunk.length < text.length,
    content: chunk,
  };
}

export function executeQueryAttachmentRows(
  row: AssistantAttachmentRow,
  args: Record<string, unknown>,
): object {
  const sheet = selectSheet(
    row,
    typeof args.sheet === "string" && args.sheet.trim()
      ? args.sheet.trim()
      : null,
  );
  const search = typeof args.search === "string" ? args.search : null;
  const filters = parseFilters(args.filters);
  const matched = filterSheetRows(sheet, search, filters);

  const sortBy =
    typeof args.sortBy === "string" && args.sortBy.trim()
      ? args.sortBy.trim()
      : null;
  const direction = args.direction === "desc" ? "desc" : "asc";
  if (sortBy) {
    const sortIdx = columnIndex(sheet, sortBy);
    matched.sort((left, right) => {
      const cmp = compareCells(left[sortIdx] ?? null, right[sortIdx] ?? null);
      return direction === "desc" ? -cmp : cmp;
    });
  }

  let colIndices = sheet.columns.map((_, idx) => idx);
  if (Array.isArray(args.columns) && args.columns.length) {
    colIndices = args.columns.map((col) => {
      if (typeof col !== "string") {
        throw new InputError("columns must be an array of column names");
      }
      return columnIndex(sheet, col);
    });
  }

  const offset =
    typeof args.offset === "number" &&
    Number.isInteger(args.offset) &&
    args.offset >= 0
      ? args.offset
      : 0;
  const limit =
    typeof args.limit === "number" &&
    Number.isInteger(args.limit) &&
    args.limit >= 1
      ? Math.min(args.limit, 50)
      : 25;
  const page = matched.slice(offset, offset + limit);

  return {
    attachmentId: row.id,
    filename: row.filename,
    sheet: sheet.name,
    columns: colIndices.map((idx) => sheet.columns[idx]),
    totalRows: sheet.totalRows,
    parsedRows: sheet.rows.length,
    truncated: sheet.truncated,
    matchedCount: matched.length,
    offset,
    hasMore: offset + page.length < matched.length,
    rows: page.map((entry) => rowToRecord(sheet.columns, colIndices, entry)),
  };
}

export function executeAggregateAttachment(
  row: AssistantAttachmentRow,
  args: Record<string, unknown>,
): object {
  const sheet = selectSheet(
    row,
    typeof args.sheet === "string" && args.sheet.trim()
      ? args.sheet.trim()
      : null,
  );
  const search = typeof args.search === "string" ? args.search : null;
  const filters = parseFilters(args.filters);
  const matched = filterSheetRows(sheet, search, filters);

  const groupCols: { name: string; index: number }[] = [];
  if (Array.isArray(args.groupBy)) {
    if (args.groupBy.length > 5) {
      throw new InputError("Expected up to 5 groupBy columns");
    }
    for (const col of args.groupBy) {
      if (typeof col !== "string") {
        throw new InputError("groupBy must contain column names");
      }
      const idx = columnIndex(sheet, col);
      groupCols.push({ name: sheet.columns[idx], index: idx });
    }
  }

  if (
    !Array.isArray(args.metrics) ||
    !args.metrics.length ||
    args.metrics.length > 10
  ) {
    throw new InputError("Expected 1 to 10 metrics");
  }
  const metrics: (AggregateMetric & { colIdx: number | null; key: string })[] =
    args.metrics.map((raw, idx) => {
      const item = objectInput(raw, ["op", "column", "alias"]);
      if (
        typeof item.op !== "string" ||
        !(METRIC_OPS as readonly string[]).includes(item.op)
      ) {
        throw new InputError("Invalid metric op");
      }
      const op = item.op as MetricOp;
      const column =
        typeof item.column === "string" && item.column.trim()
          ? item.column.trim()
          : null;
      if (op !== "count" && !column) {
        throw new InputError(`Metric "${op}" requires a column`);
      }
      const colIdx = column ? columnIndex(sheet, column) : null;
      const alias =
        typeof item.alias === "string" && item.alias.trim()
          ? item.alias.trim()
          : null;
      const key =
        alias ??
        (column ? `${op}_${sheet.columns[colIdx!]}` : `${op}_${idx + 1}`);
      return { op, column, alias, colIdx, key };
    });

  const groups = new Map<
    string,
    { keyValues: Record<string, TableCellValue>; rows: TableCellValue[][] }
  >();
  if (!groupCols.length) {
    groups.set("__all__", { keyValues: {}, rows: matched });
  } else {
    for (const entry of matched) {
      const keyParts = groupCols.map((g) => entry[g.index] ?? null);
      const mapKey = JSON.stringify(keyParts);
      let group = groups.get(mapKey);
      if (!group) {
        const keyValues: Record<string, TableCellValue> = {};
        for (const g of groupCols) {
          keyValues[g.name] = entry[g.index] ?? null;
        }
        group = { keyValues, rows: [] };
        groups.set(mapKey, group);
      }
      group.rows.push(entry);
    }
  }

  const computed = [...groups.values()].map((group) => {
    const out: Record<string, TableCellValue> = { ...group.keyValues };
    for (const metric of metrics) {
      if (metric.op === "count") {
        out[metric.key] =
          metric.colIdx === null
            ? group.rows.length
            : group.rows.filter((r) => r[metric.colIdx!] !== null).length;
        continue;
      }
      if (metric.op === "count_distinct") {
        const distinct = new Set(
          group.rows
            .map((r) => r[metric.colIdx!])
            .filter((v) => v !== null)
            .map((v) => String(v)),
        );
        out[metric.key] = distinct.size;
        continue;
      }
      const nums = group.rows
        .map((r) => toNumber(r[metric.colIdx!] ?? null))
        .filter((n): n is number => n !== null);
      if (!nums.length) {
        out[metric.key] = null;
        continue;
      }
      if (metric.op === "sum") {
        out[metric.key] = Number(
          nums.reduce((acc, n) => acc + n, 0).toFixed(10),
        );
      } else if (metric.op === "avg") {
        out[metric.key] = Number(
          (nums.reduce((acc, n) => acc + n, 0) / nums.length).toFixed(10),
        );
      } else if (metric.op === "min") {
        out[metric.key] = Math.min(...nums);
      } else {
        out[metric.key] = Math.max(...nums);
      }
    }
    return out;
  });

  const sortBy =
    typeof args.sortBy === "string" && args.sortBy.trim()
      ? args.sortBy.trim()
      : null;
  const direction = args.direction === "desc" ? "desc" : "asc";
  if (sortBy) {
    computed.sort((left, right) => {
      const cmp = compareCells(left[sortBy] ?? null, right[sortBy] ?? null);
      return direction === "desc" ? -cmp : cmp;
    });
  }

  const limit =
    typeof args.limit === "number" &&
    Number.isInteger(args.limit) &&
    args.limit >= 1
      ? Math.min(args.limit, 100)
      : 50;

  return {
    attachmentId: row.id,
    filename: row.filename,
    sheet: sheet.name,
    totalRows: sheet.totalRows,
    parsedRows: sheet.rows.length,
    truncated: sheet.truncated,
    matchedRows: matched.length,
    groupCount: computed.length,
    hasMore: computed.length > limit,
    groups: computed.slice(0, limit),
  };
}

export async function executeAttachmentTool(
  db: Knex,
  ownerId: string,
  conversationId: string | null,
  name: string,
  args: Record<string, unknown>,
): Promise<object> {
  if (!conversationId) {
    throw new InputError("Attachments require an active saved conversation");
  }
  const attachmentId = parseId(args.attachmentId);
  const row = await loadOwnedAttachment(
    db,
    ownerId,
    conversationId,
    attachmentId,
  );
  if (!row) {
    throw new InputError("Attachment not found in this conversation");
  }
  if (name === "inspect_attachment") {
    return executeInspectAttachment(row, args);
  }
  if (name === "query_attachment_rows") {
    return executeQueryAttachmentRows(row, args);
  }
  if (name === "aggregate_attachment") {
    return executeAggregateAttachment(row, args);
  }
  throw new InputError("Unknown attachment tool");
}
