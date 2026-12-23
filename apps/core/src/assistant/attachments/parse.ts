import path from "node:path";
import type { AssistantAttachmentKind } from "@asmblyr/quorum-contracts";
import { fileError, rasterType } from "../../files/validation.js";
import {
  ACCEPTED_ATTACHMENT_EXTENSIONS,
  IMAGE_EXTENSIONS,
  INLINE_TEXT_EXTENSIONS,
  MAX_ATTACHMENT_BYTES,
  MAX_IMAGE_ATTACHMENT_BYTES,
  MAX_INLINE_ATTACHMENT_BYTES,
  type AttachmentMeta,
  type ParsedTableData,
} from "./limits.js";
import { parseCsvBuffer, parseXlsxBuffer } from "./table-parser.js";
import {
  parseDocxBuffer,
  parsePdfBuffer,
  parsePlainTextBuffer,
} from "./document-parser.js";

export interface ParsedAttachment {
  kind: AssistantAttachmentKind;
  mimeType: string;
  extractedText: string | null;
  structuredData: ParsedTableData | null;
  meta: AttachmentMeta;
  requiresStorage: boolean;
}

const MIME_BY_EXTENSION: Record<string, string> = {
  ".csv": "text/csv",
  ".tsv": "text/tab-separated-values",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".pdf": "application/pdf",
  ".docx":
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".txt": "text/plain",
  ".md": "text/markdown",
  ".json": "application/json",
  ".yaml": "application/yaml",
  ".yml": "application/yaml",
  ".log": "text/plain",
  ".xml": "application/xml",
};

export async function parseUploadedAttachment(
  content: Buffer,
  input: { filename: string; mimeType: string },
  storageConfigured: boolean,
): Promise<ParsedAttachment> {
  if (!content.length) {
    throw fileError("Файл пуст", 400);
  }
  const ext = path.extname(input.filename).toLowerCase();
  if (!ACCEPTED_ATTACHMENT_EXTENSIONS.includes(ext)) {
    throw fileError(
      `Неподдерживаемый тип файла (${ext || "без расширения"}). Поддерживаются изображения (PNG, JPEG, WebP, GIF), таблицы (CSV, TSV, XLSX) и документы (PDF, DOCX, TXT, MD, JSON, YAML, XML).`,
      400,
    );
  }

  const isInlineEligible = INLINE_TEXT_EXTENSIONS.includes(ext);
  if (!storageConfigured && !isInlineEligible) {
    throw fileError(
      "Для загрузки изображений, PDF и Office-файлов подключите S3-хранилище в настройках интеграций. Текстовые файлы и CSV до 200 КБ доступны без S3.",
      503,
    );
  }
  if (!storageConfigured && content.length > MAX_INLINE_ATTACHMENT_BYTES) {
    throw fileError(
      "Без подключённого S3-хранилища доступны файлы до 200 КБ.",
      413,
    );
  }
  if (content.length > MAX_ATTACHMENT_BYTES) {
    throw fileError("Размер файла превышает лимит 10 МБ.", 413);
  }

  if ((IMAGE_EXTENSIONS as readonly string[]).includes(ext)) {
    if (content.length > MAX_IMAGE_ATTACHMENT_BYTES) {
      throw fileError("Размер изображения превышает лимит 5 МБ.", 413);
    }
    const detected = rasterType(content);
    if (!detected) {
      throw fileError(
        "Файл не прошёл проверку подписи изображения (PNG, JPEG, WebP или GIF).",
        400,
      );
    }
    return {
      kind: "image",
      mimeType: detected,
      extractedText: null,
      structuredData: null,
      meta: {},
      requiresStorage: true,
    };
  }

  if (ext === ".csv" || ext === ".tsv") {
    const parsed = parseCsvBuffer(content, ext === ".tsv");
    return {
      kind: "table",
      mimeType: MIME_BY_EXTENSION[ext],
      extractedText: parsed.previewText,
      structuredData: parsed.structured,
      meta: parsed.meta,
      requiresStorage: false,
    };
  }

  if (ext === ".xlsx") {
    const parsed = parseXlsxBuffer(content);
    return {
      kind: "table",
      mimeType: MIME_BY_EXTENSION[ext],
      extractedText: parsed.previewText,
      structuredData: parsed.structured,
      meta: parsed.meta,
      requiresStorage: true,
    };
  }

  if (ext === ".pdf") {
    const parsed = await parsePdfBuffer(content);
    return {
      kind: "document",
      mimeType: MIME_BY_EXTENSION[ext],
      extractedText: parsed.extractedText,
      structuredData: null,
      meta: parsed.meta,
      requiresStorage: true,
    };
  }

  if (ext === ".docx") {
    const parsed = parseDocxBuffer(content);
    return {
      kind: "document",
      mimeType: MIME_BY_EXTENSION[ext],
      extractedText: parsed.extractedText,
      structuredData: null,
      meta: parsed.meta,
      requiresStorage: true,
    };
  }

  const parsed = parsePlainTextBuffer(content);
  return {
    kind: "document",
    mimeType: MIME_BY_EXTENSION[ext] ?? "text/plain",
    extractedText: parsed.extractedText,
    structuredData: null,
    meta: parsed.meta,
    requiresStorage: false,
  };
}
