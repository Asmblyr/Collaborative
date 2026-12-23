import { unzipSync } from "fflate";
import { extractText } from "unpdf";
import { fileError } from "../../files/validation.js";
import {
  decodeXmlEntities,
  MAX_DOCX_UNCOMPRESSED_BYTES,
  MAX_EXTRACTED_TEXT_CHARS,
  type AttachmentMeta,
} from "./limits.js";

function clipText(raw: string): { text: string; truncated: boolean } {
  const normalized = raw
    .replace(/\r\n?/g, "\n")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim();
  if (normalized.length <= MAX_EXTRACTED_TEXT_CHARS) {
    return { text: normalized, truncated: false };
  }
  return {
    text: normalized.slice(0, MAX_EXTRACTED_TEXT_CHARS),
    truncated: true,
  };
}

export function parsePlainTextBuffer(buffer: Buffer): {
  extractedText: string;
  meta: AttachmentMeta;
} {
  if (buffer.includes(0)) {
    throw fileError(
      "Файл содержит двоичные данные и не является текстовым",
      400,
    );
  }
  let raw: string;
  try {
    raw = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    throw fileError("Ожидается текстовый файл в кодировке UTF-8", 400);
  }
  if (raw.startsWith("\uFEFF")) {
    raw = raw.slice(1);
  }
  const { text, truncated } = clipText(raw);
  return {
    extractedText: text,
    meta: truncated ? { truncated: true } : {},
  };
}

function extractWordXmlText(xml: string): string {
  const withBreaks = xml
    .replace(/<w:tab\b[^>]*\/>/g, "\t")
    .replace(/<w:br\b[^>]*\/>/g, "\n")
    .replace(/<w:cr\b[^>]*\/>/g, "\n")
    .replace(/<\/w:tc>/g, "\t")
    .replace(/<\/w:tr>/g, "\n")
    .replace(/<\/w:p>/g, "\n");
  const stripped = withBreaks.replace(/<[^>]+>/g, "");
  return decodeXmlEntities(stripped)
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .join("\n");
}

export function parseDocxBuffer(buffer: Buffer): {
  extractedText: string;
  meta: AttachmentMeta;
} {
  if (
    buffer.length < 4 ||
    buffer[0] !== 0x50 ||
    buffer[1] !== 0x4b ||
    buffer[2] !== 0x03 ||
    buffer[3] !== 0x04
  ) {
    throw fileError("Файл не является корректным DOCX-архивом", 400);
  }
  let declaredBytes = 0;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(new Uint8Array(buffer), {
      filter(entry) {
        const lower = entry.name.toLowerCase();
        const needed =
          lower === "word/document.xml" ||
          /^word\/(?:header|footer)\d*\.xml$/.test(lower);
        if (!needed) {
          return false;
        }
        declaredBytes += entry.originalSize;
        if (
          entry.originalSize > MAX_DOCX_UNCOMPRESSED_BYTES ||
          declaredBytes > MAX_DOCX_UNCOMPRESSED_BYTES
        ) {
          throw fileError(
            "DOCX-файл слишком велик после распаковки (лимит 12 МБ)",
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
    throw fileError("Не удалось прочитать DOCX-файл", 400);
  }
  let actualBytes = 0;
  for (const data of Object.values(files)) {
    actualBytes += data.byteLength;
    if (actualBytes > MAX_DOCX_UNCOMPRESSED_BYTES) {
      throw fileError(
        "DOCX-файл слишком велик после распаковки (лимит 12 МБ)",
        400,
      );
    }
  }
  const byLower = new Map<string, Uint8Array>();
  for (const [name, data] of Object.entries(files)) {
    byLower.set(name.toLowerCase(), data);
  }
  const docData = byLower.get("word/document.xml");
  if (!docData) {
    throw fileError("DOCX-файл не содержит текста (word/document.xml)", 400);
  }
  const decoder = new TextDecoder("utf-8");
  const sections: string[] = [extractWordXmlText(decoder.decode(docData))];
  for (const [name, data] of byLower.entries()) {
    if (name !== "word/document.xml") {
      const part = extractWordXmlText(decoder.decode(data)).trim();
      if (part) {
        sections.push(part);
      }
    }
  }
  const { text, truncated } = clipText(sections.join("\n\n"));
  return {
    extractedText: text,
    meta: truncated ? { truncated: true } : {},
  };
}

export async function parsePdfBuffer(buffer: Buffer): Promise<{
  extractedText: string;
  meta: AttachmentMeta;
}> {
  if (
    buffer.length < 5 ||
    buffer.subarray(0, 5).toString("ascii") !== "%PDF-"
  ) {
    throw fileError("Файл не является корректным PDF-документом", 400);
  }
  try {
    const result = await extractText(new Uint8Array(buffer), {
      mergePages: false,
    });
    const pages = Array.isArray(result.text)
      ? result.text
      : [String(result.text ?? "")];
    const formatted =
      pages.length > 1
        ? pages
            .map((pageText, idx) => {
              const trimmed = pageText.trim();
              return trimmed ? `[Page ${idx + 1}]\n${trimmed}` : "";
            })
            .filter(Boolean)
            .join("\n\n")
        : (pages[0] ?? "");
    const { text, truncated } = clipText(formatted);
    return {
      extractedText: text,
      meta: {
        pageCount: result.totalPages ?? pages.length,
        ...(truncated ? { truncated: true } : {}),
      },
    };
  } catch (error) {
    if (error && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    throw fileError("Не удалось прочитать PDF-файл", 400);
  }
}
