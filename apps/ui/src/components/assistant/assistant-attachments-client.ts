import type {
  AssistantAttachmentKind,
  AssistantAttachmentSummary,
  AssistantAttachmentsStatus,
} from "@asmblyr/quorum-contracts";
import { originalCopy, type UiCopy } from "@/lib/ui-copy-types";

const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif"]);
const TABLE_EXTENSIONS = new Set([".csv", ".tsv", ".xlsx"]);

export function fileExtension(filename: string): string {
  const dot = filename.lastIndexOf(".");
  return dot >= 0 ? filename.slice(dot).toLowerCase() : "";
}

export function guessAttachmentKind(file: File): AssistantAttachmentKind {
  const ext = fileExtension(file.name);
  if (IMAGE_EXTENSIONS.has(ext) || file.type.startsWith("image/")) {
    return "image";
  }
  if (TABLE_EXTENSIONS.has(ext)) {
    return "table";
  }
  return "document";
}

export function formatAttachmentSize(
  bytes: number,
  copy: UiCopy = originalCopy,
): string {
  if (bytes < 1024) {
    return `${bytes} ${copy("Б")}`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} ${copy("КБ")}`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} ${copy("МБ")}`;
}

export function validateAttachmentBeforeUpload(
  file: File,
  status: AssistantAttachmentsStatus | undefined,
  currentCount: number,
  copy: UiCopy = originalCopy,
): string | null {
  const maxPerMessage = status?.maxPerMessage ?? 4;
  if (currentCount >= maxPerMessage) {
    return copy("Можно прикрепить не более {{value0}} файлов к сообщению.", {
      value0: maxPerMessage,
    });
  }
  if (file.size <= 0) {
    return copy("Файл пуст.");
  }
  const ext = fileExtension(file.name);
  if (status && !status.acceptedExtensions.includes(ext)) {
    if (!status.storageConfigured) {
      return copy(
        "Без подключённого S3 доступны только CSV, TSV и текстовые файлы до 200 КБ.",
      );
    }
    return copy("Формат файла «{{value0}}» не поддерживается.", {
      value0: ext || file.name,
    });
  }
  const isImage = IMAGE_EXTENSIONS.has(ext);
  const limit = isImage
    ? (status?.maxImageBytes ?? 5 * 1024 * 1024)
    : (status?.maxFileBytes ?? 10 * 1024 * 1024);
  if (file.size > limit) {
    return copy("Файл «{{value0}}» превышает лимит {{value1}}.", {
      value0: file.name,
      value1: formatAttachmentSize(limit, copy),
    });
  }
  return null;
}

export async function uploadAssistantAttachment(
  file: File,
  signal?: AbortSignal,
  copy: UiCopy = originalCopy,
): Promise<AssistantAttachmentSummary> {
  const filename = file.name?.trim() || "pasted-image.png";
  const response = await fetch("/api/assistant/attachments", {
    method: "POST",
    body: file,
    headers: {
      "content-type": "application/octet-stream",
      "x-file-name": encodeURIComponent(filename),
      "x-file-type": file.type || "application/octet-stream",
    },
    signal,
  });
  const body = (await response.json().catch(() => ({}))) as {
    data?: AssistantAttachmentSummary;
    message?: string;
  };
  if (!response.ok || !body.data) {
    throw new Error(body.message || copy("Не удалось загрузить файл."));
  }
  return body.data;
}

export async function deleteAssistantAttachment(id: string): Promise<void> {
  await fetch(`/api/assistant/attachments/${encodeURIComponent(id)}`, {
    method: "DELETE",
  }).catch(() => {});
}

export function normalizePastedFile(file: File, index: number): File {
  if (file.name && fileExtension(file.name)) {
    return file;
  }
  const extByMime: Record<string, string> = {
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/webp": ".webp",
    "image/gif": ".gif",
    "text/csv": ".csv",
    "text/plain": ".txt",
    "application/pdf": ".pdf",
  };
  const ext = extByMime[file.type.toLowerCase()] ?? ".png";
  const base = file.name?.trim() || `clipboard-${Date.now()}-${index + 1}`;
  return new File([file], `${base}${ext}`, {
    type: file.type || "image/png",
  });
}
