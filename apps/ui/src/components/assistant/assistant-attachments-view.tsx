"use client";

import { useState } from "react";
import {
  AlertCircle,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  LoaderCircle,
  X,
} from "lucide-react";
import type { AssistantAttachmentSummary } from "@asmblyr/quorum-contracts";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@asmblyr/quorum-kit/ui/dialog";
import { useUiCopy } from "@/lib/ui-copy";
import type { ComposerAttachment } from "./assistant-types";
import { formatAttachmentSize } from "./assistant-attachments-client";

function attachmentMetaText(
  attachment: Pick<
    AssistantAttachmentSummary,
    "kind" | "size" | "rowCount" | "pageCount"
  >,
  copy: ReturnType<typeof useUiCopy>,
): string {
  const parts: string[] = [formatAttachmentSize(attachment.size, copy)];
  if (attachment.kind === "table" && attachment.rowCount !== undefined) {
    parts.push(copy("{{value0}} строк", { value0: attachment.rowCount }));
  } else if (
    attachment.kind === "document" &&
    attachment.pageCount !== undefined
  ) {
    parts.push(copy("{{value0}} стр.", { value0: attachment.pageCount }));
  }
  return parts.join(" · ");
}

function AttachmentIcon({
  kind,
}: {
  kind: AssistantAttachmentSummary["kind"];
}) {
  if (kind === "table") {
    return (
      <FileSpreadsheet
        className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
        aria-hidden="true"
      />
    );
  }
  if (kind === "image") {
    return (
      <ImageIcon
        className="size-3.5 shrink-0 text-sky-600 dark:text-sky-400"
        aria-hidden="true"
      />
    );
  }
  return (
    <FileText
      className="size-3.5 shrink-0 text-amber-600 dark:text-amber-400"
      aria-hidden="true"
    />
  );
}

export function AssistantComposerAttachments({
  attachments,
  disabled,
  onRemove,
}: {
  attachments: readonly ComposerAttachment[];
  disabled?: boolean;
  onRemove: (localId: string) => void;
}) {
  const copy = useUiCopy();
  if (!attachments.length) {
    return null;
  }

  return (
    <div
      data-slot="assistant-composer-attachments"
      className="flex w-full flex-wrap gap-1.5"
    >
      {attachments.map((item) => {
        const previewSrc = item.localPreviewUrl ?? item.summary?.previewUrl;
        const meta = item.summary
          ? attachmentMetaText(item.summary, copy)
          : formatAttachmentSize(item.size, copy);

        return (
          <div
            key={item.localId}
            className={`group inline-flex max-w-full items-center gap-2 rounded-lg border px-2 py-1 text-xs ${
              item.status === "error"
                ? "border-destructive/40 bg-destructive/10 text-destructive"
                : "border-border/80 bg-muted/40 text-foreground"
            }`}
            title={item.error ?? item.filename}
          >
            {item.kind === "image" && previewSrc ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={previewSrc}
                alt={item.filename}
                className="size-7 shrink-0 rounded object-cover"
              />
            ) : (
              <span className="flex size-6 shrink-0 items-center justify-center rounded bg-background/80">
                {item.status === "uploading" ? (
                  <LoaderCircle
                    className="size-3.5 animate-spin text-muted-foreground"
                    aria-hidden="true"
                  />
                ) : item.status === "error" ? (
                  <AlertCircle
                    className="size-3.5 shrink-0 text-destructive"
                    aria-hidden="true"
                  />
                ) : (
                  <AttachmentIcon kind={item.kind} />
                )}
              </span>
            )}
            <div className="min-w-0 max-w-44">
              <p className="truncate font-medium leading-tight">
                {item.filename}
              </p>
              <p className="truncate text-[10px] leading-tight text-muted-foreground">
                {item.status === "uploading"
                  ? copy("Загрузка…")
                  : item.status === "error"
                    ? (item.error ?? copy("Ошибка загрузки"))
                    : meta}
              </p>
            </div>
            <button
              type="button"
              disabled={disabled}
              aria-label={copy("Убрать файл")}
              className="ml-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
              onClick={() => onRemove(item.localId)}
            >
              <X
                className="size-3"
                aria-hidden="true"
              />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function AssistantMessageAttachments({
  attachments,
}: {
  attachments?: readonly AssistantAttachmentSummary[];
}) {
  const copy = useUiCopy();
  const [preview, setPreview] = useState<AssistantAttachmentSummary | null>(
    null,
  );
  if (!attachments?.length) {
    return null;
  }

  return (
    <>
      <div
        data-slot="assistant-message-attachments"
        className="flex flex-wrap justify-end gap-1.5"
      >
        {attachments.map((item) => {
          const meta = attachmentMetaText(item, copy);
          if (item.kind === "image" && item.previewUrl) {
            return (
              <button
                key={item.id}
                type="button"
                className="group relative overflow-hidden rounded-xl border border-border/70 bg-muted/30 transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                title={item.filename}
                onClick={() => setPreview(item)}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={item.previewUrl}
                  alt={item.filename}
                  className="max-h-36 max-w-52 object-cover"
                />
                <span className="absolute inset-x-0 bottom-0 truncate bg-black/55 px-2 py-0.5 text-left text-[10px] text-white opacity-0 transition-opacity group-hover:opacity-100">
                  {item.filename}
                </span>
              </button>
            );
          }

          return (
            <div
              key={item.id}
              className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-border/70 bg-muted/50 px-2.5 py-1.5 text-xs text-foreground"
              title={`${item.filename} · ${meta}`}
            >
              <AttachmentIcon kind={item.kind} />
              <div className="min-w-0 max-w-52">
                <p className="truncate font-medium leading-tight">
                  {item.filename}
                </p>
                <p className="truncate text-[10px] leading-tight text-muted-foreground">
                  {meta}
                </p>
              </div>
            </div>
          );
        })}
      </div>
      <Dialog
        open={Boolean(preview)}
        onOpenChange={(open) => {
          if (!open) {
            setPreview(null);
          }
        }}
      >
        <DialogContent className="max-w-3xl p-4">
          <DialogTitle className="truncate pr-6 text-sm font-medium">
            {preview?.filename ?? copy("Просмотр изображения")}
          </DialogTitle>
          {preview?.previewUrl && (
            <div className="flex max-h-[75dvh] items-center justify-center overflow-auto">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={preview.previewUrl}
                alt={preview.filename}
                className="max-h-[70dvh] w-auto rounded-lg object-contain"
              />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
