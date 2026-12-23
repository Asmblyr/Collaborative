import type {
  AssistantAttachmentKind,
  AssistantAttachmentSummary,
  AssistantAttachmentsStatus,
} from "@asmblyr/quorum-contracts";

export const MAX_ATTACHMENTS_PER_MESSAGE = 4;
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const MAX_IMAGE_ATTACHMENT_BYTES = 5 * 1024 * 1024;
export const MAX_NATIVE_PDF_BYTES = 4 * 1024 * 1024;
export const MAX_INLINE_ATTACHMENT_BYTES = 200 * 1024;
export const MAX_EXTRACTED_TEXT_CHARS = 48_000;
export const MAX_INLINE_TEXT_PREVIEW_CHARS = 12_000;
export const MAX_TABLE_SHEETS = 10;
export const MAX_TABLE_ROWS = 5_000;
export const MAX_TABLE_COLS = 100;
export const MAX_CELL_CHARS = 500;
export const MAX_ZIP_UNCOMPRESSED_BYTES = 24 * 1024 * 1024;
export const MAX_DOCX_UNCOMPRESSED_BYTES = 12 * 1024 * 1024;
export const DRAFT_TTL_MS = 24 * 60 * 60 * 1000;

export const IMAGE_EXTENSIONS = [
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
] as const;

export const TABLE_EXTENSIONS = [".csv", ".tsv", ".xlsx"] as const;

export const DOCUMENT_EXTENSIONS = [
  ".pdf",
  ".docx",
  ".txt",
  ".md",
  ".json",
  ".yaml",
  ".yml",
  ".log",
  ".xml",
] as const;

export const INLINE_TEXT_EXTENSIONS: readonly string[] = [
  ".csv",
  ".tsv",
  ".txt",
  ".md",
  ".json",
  ".yaml",
  ".yml",
  ".log",
  ".xml",
];

export const ACCEPTED_ATTACHMENT_EXTENSIONS: readonly string[] = [
  ...IMAGE_EXTENSIONS,
  ...TABLE_EXTENSIONS,
  ...DOCUMENT_EXTENSIONS,
];

export type TableCellValue = string | number | boolean | null;

export interface ParsedTableSheet {
  name: string;
  columns: string[];
  rows: TableCellValue[][];
  totalRows: number;
  truncated: boolean;
}

export interface ParsedTableData {
  sheets: ParsedTableSheet[];
}

export interface AttachmentMeta {
  sheetCount?: number;
  rowCount?: number;
  columns?: string[];
  pageCount?: number;
  truncated?: boolean;
}

export interface AssistantAttachmentRow {
  id: string;
  user_id: string;
  conversation_id: string | null;
  storage: string;
  object_key: string | null;
  filename: string;
  mime_type: string;
  kind: AssistantAttachmentKind;
  size: string | number;
  sha256: string;
  extracted_text: string | null;
  structured_data: ParsedTableData | null;
  meta: AttachmentMeta | null;
  status: "uploading" | "draft" | "attached" | "failed";
  created_at: Date;
  expires_at: Date | null;
}

export function assistantAttachmentsStatus(
  storageConfigured: boolean,
): AssistantAttachmentsStatus {
  return {
    enabled: true,
    storageConfigured,
    maxPerMessage: MAX_ATTACHMENTS_PER_MESSAGE,
    maxFileBytes: storageConfigured
      ? MAX_ATTACHMENT_BYTES
      : MAX_INLINE_ATTACHMENT_BYTES,
    maxImageBytes: MAX_IMAGE_ATTACHMENT_BYTES,
    maxInlineBytes: MAX_INLINE_ATTACHMENT_BYTES,
    acceptedExtensions: storageConfigured
      ? [...ACCEPTED_ATTACHMENT_EXTENSIONS]
      : [...INLINE_TEXT_EXTENSIONS],
  };
}

export function toAttachmentSummary(
  row: AssistantAttachmentRow,
): AssistantAttachmentSummary {
  const meta = row.meta ?? {};
  return {
    id: row.id,
    filename: row.filename,
    mimeType: row.mime_type,
    kind: row.kind,
    size: Number(row.size),
    previewUrl:
      row.kind === "image" && row.object_key
        ? `/api/assistant/attachments/${encodeURIComponent(row.id)}/preview`
        : null,
    ...(meta.sheetCount !== undefined ? { sheetCount: meta.sheetCount } : {}),
    ...(meta.rowCount !== undefined ? { rowCount: meta.rowCount } : {}),
    ...(meta.columns?.length ? { columns: meta.columns } : {}),
    ...(meta.pageCount !== undefined ? { pageCount: meta.pageCount } : {}),
    ...(meta.truncated ? { truncated: true } : {}),
  };
}

export function decodeXmlEntities(text: string): string {
  return text.replace(
    /&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g,
    (match, entity: string) => {
      if (entity === "amp") return "&";
      if (entity === "lt") return "<";
      if (entity === "gt") return ">";
      if (entity === "quot") return '"';
      if (entity === "apos") return "'";
      const code = entity.startsWith("#x")
        ? Number.parseInt(entity.slice(2), 16)
        : Number.parseInt(entity.slice(1), 10);
      if (
        !Number.isInteger(code) ||
        code < 0 ||
        code > 0x10ffff ||
        (code >= 0xd800 && code <= 0xdfff)
      ) {
        return match;
      }
      return String.fromCodePoint(code);
    },
  );
}
