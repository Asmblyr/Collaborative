"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Upload, FolderOpen, RefreshCw, Loader2 } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { EditorDialog } from "@/components/ui/editor-dialog";
import { Button } from "@asmblyr-collaborative/kit/ui/button";
import { Badge } from "@asmblyr-collaborative/kit/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAssistantHost } from "@/components/assistant/assistant-host";
import { ItemPagination } from "@/components/items/item-pagination";
import { cn } from "@/lib/utils";
import { FileEditor } from "./file-editor";
import { FilePreview } from "./file-preview";
import { useFileUploads } from "./use-file-uploads";
import {
  filesPageHref,
  fileSize,
  fileStatus,
  type FilePage,
  type StoredFile,
} from "./types";
import { useWorkspace } from "@/components/workspaces/workspace-provider";
import { useUiCopy } from "@/lib/ui-copy";

export function FilesWorkspace({
  result,
  query,
}: {
  result: FilePage;
  query: string;
}) {
  const copy = useUiCopy();
  const router = useRouter();
  const workspace = useWorkspace();
  const [navigating, startTransition] = useTransition();
  const assistantAvailable = Boolean(useAssistantHost()?.available);
  const input = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState<StoredFile | null>(null);
  const [busy, setBusy] = useState(false);

  function navigate(page: number, limit = result.meta.limit) {
    const href = filesPageHref(page, limit, query);
    startTransition(() => {
      router.push(workspace?.href(href) ?? href, { scroll: false });
    });
  }

  const {
    uploading,
    message,
    error,
    dragging,
    disabled,
    upload,
    handleDrop,
    handleDragOver,
    handleDragLeave,
  } = useFileUploads({
    meta: result.meta,
    onFirstPage: () => navigate(1),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title={copy("Файлы")}
        description={copy("Изображения, документы и материалы вашей команды.")}
      >
        <Button
          variant="outline"
          size="icon"
          disabled={navigating}
          aria-label={copy("Обновить файлы")}
          onClick={() => {
            startTransition(() => {
              router.refresh();
            });
          }}
        >
          <RefreshCw
            className={navigating ? "animate-spin" : undefined}
            aria-hidden
          />
        </Button>
        <Button
          disabled={disabled}
          onClick={() => input.current?.click()}
        >
          {uploading ? (
            <Loader2
              className="animate-spin"
              aria-hidden
            />
          ) : (
            <Upload aria-hidden />
          )}
          {copy("Загрузить файлы")}
        </Button>
        <input
          ref={input}
          className="sr-only"
          tabIndex={-1}
          aria-label={copy("Выберите файлы для загрузки")}
          type="file"
          multiple
          disabled={disabled}
          onChange={(event) => {
            void upload(Array.from(event.target.files ?? []));
            event.target.value = "";
          }}
        />
      </PageHeader>
      {!result.meta.storageConfigured && (
        <p
          role="status"
          className="rounded-xl border bg-muted/40 p-4 text-sm text-muted-foreground"
        >
          {copy("Загрузка недоступна: хранилище ещё не подключено.")}
        </p>
      )}
      {uploading && (
        <p
          role="status"
          className="flex items-center gap-2 text-sm"
        >
          <Loader2 className="size-4 animate-spin" />
          {copy("Загружаем")} {uploading}
        </p>
      )}
      {message && (
        <p
          role="status"
          className="text-sm text-muted-foreground"
        >
          {message}
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="text-sm text-destructive"
        >
          {error}
        </p>
      )}
      <section
        aria-label={copy("Библиотека файлов")}
        aria-busy={navigating || undefined}
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        className={cn(
          "overflow-hidden rounded-xl border transition-[color,background-color,border-color,opacity] duration-150",
          dragging
            ? "border-primary bg-primary/5 ring-2 ring-primary/20"
            : "bg-card",
          navigating && "opacity-65",
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3 text-xs text-muted-foreground">
          <span>
            {query
              ? copy("Результаты поиска: {{value0}}", { value0: query })
              : copy.plural(result.meta.total, {
                  one: "Всего {{count}} файл",
                  few: "Всего {{count}} файла",
                  many: "Всего {{count}} файлов",
                })}
          </span>
          <span>
            {copy("Перетащите файлы сюда · до")}{" "}
            {fileSize(result.meta.maxFileBytes, copy)} {copy("каждый")}
          </span>
        </div>
        {!result.data.length ? (
          <div className="flex min-h-80 flex-col items-center justify-center gap-3 px-6 py-14 text-center">
            <div className="mb-1 flex size-14 items-center justify-center rounded-2xl bg-muted">
              <FolderOpen className="size-6 text-muted-foreground" />
            </div>
            <h2 className="font-medium">
              {query
                ? copy("Файлы не найдены")
                : copy("Здесь будут ваши файлы")}
            </h2>
            <p className="max-w-sm text-sm text-muted-foreground">
              {query
                ? copy("Попробуйте другое название в поле поиска.")
                : copy(
                    "Добавьте изображения и документы. У каждого файла будут своё название, описание и история изменений.",
                  )}
            </p>
            {query ? (
              <Button
                className="mt-2"
                variant="outline"
                onClick={() => {
                  startTransition(() => {
                    router.push(workspace?.href("/files") ?? "/files");
                  });
                }}
              >
                {copy("Сбросить поиск")}
              </Button>
            ) : (
              <Button
                className="mt-2"
                variant="outline"
                disabled={disabled}
                onClick={() => input.current?.click()}
              >
                <Upload aria-hidden />
                {copy("Выбрать файлы")}
              </Button>
            )}
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-5">{copy("Название")}</TableHead>
                <TableHead>{copy("Тип")}</TableHead>
                <TableHead>{copy("Размер")}</TableHead>
                <TableHead>{copy("Загружен")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.data.map((file) => (
                <TableRow
                  key={file.id}
                  className="cursor-pointer"
                  onClick={() => setSelected(file)}
                >
                  <TableCell className="pl-5">
                    <div className="flex items-center gap-3 py-1">
                      <FilePreview
                        file={file}
                        compact
                      />
                      <div className="min-w-0">
                        <button
                          className="max-w-[45vw] truncate text-left font-medium hover:underline sm:max-w-lg"
                          onClick={(event) => {
                            event.stopPropagation();
                            setSelected(file);
                          }}
                        >
                          {file.title}
                        </button>
                        <p className="max-w-[45vw] truncate text-xs text-muted-foreground sm:max-w-lg">
                          {file.filename}
                        </p>
                      </div>
                      {file.status !== "ready" && (
                        <Badge
                          variant={
                            file.status === "failed"
                              ? "destructive"
                              : "secondary"
                          }
                        >
                          {copy(fileStatus[file.status])}
                        </Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {file.mimeType}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">
                    {fileSize(file.size, copy)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">
                    {new Date(file.createdAt).toLocaleDateString(
                      copy.locale === "en" ? "en-US" : "ru-RU",
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>
      {result.meta.total > 0 && (
        <div className={assistantAvailable ? "pr-16 sm:pr-20" : undefined}>
          <ItemPagination
            page={{
              number: result.meta.page,
              size: result.meta.limit,
              total: String(result.meta.total),
              sort: "created_at",
              direction: "desc",
            }}
            pathname="/files"
            q={query}
            filter=""
            pending={navigating}
            buildHref={(number) =>
              filesPageHref(number, result.meta.limit, query)
            }
            onPage={(page) => navigate(page)}
            onSize={(limit) => navigate(1, limit)}
          />
        </div>
      )}
      <EditorDialog
        open={Boolean(selected)}
        title={selected?.title ?? copy("Файл")}
        eyebrow={copy("Библиотека файлов")}
        busy={busy}
        onClose={() => {
          if (!busy) {
            setSelected(null);
          }
        }}
      >
        {(_, close) =>
          selected && (
            <FileEditor
              key={selected.id}
              file={selected}
              readOnly={!result.meta.canManage}
              onBusy={setBusy}
              onChange={(file) => {
                setSelected(file);
                router.refresh();
              }}
              onDelete={() => {
                close();
                router.refresh();
              }}
            />
          )
        }
      </EditorDialog>
    </div>
  );
}
