"use client";
import { useState } from "react";
import Link from "next/link";
import { ChevronDown, Database, Plug } from "lucide-react";
import { Button } from "@asmblyr/quorum-kit/ui/button";
import { EditorDialog } from "@/components/ui/editor-dialog";
import { GoogleConnectionPanel } from "../settings/google-connection-panel";
import { useUiCopy } from "@/lib/ui-copy";
import { AssistantDataControl } from "./assistant-data-control";
import { AssistantIconButton } from "./assistant-icon-button";

export function AssistantConnections({
  showLabel = false,
  triggerVariant,
  dataEnabled = true,
  descriptionId,
  availableCollectionsCount,
  canManageCollections = false,
}: {
  showLabel?: boolean;
  triggerVariant?: "icon" | "label" | "status";
  dataEnabled?: boolean;
  descriptionId?: string;
  availableCollectionsCount?: number;
  canManageCollections?: boolean;
}) {
  const copy = useUiCopy();
  const [open, setOpen] = useState(false);
  const mode = triggerVariant ?? (showLabel ? "label" : "icon");
  const noCollectionsExposed = dataEnabled && availableCollectionsCount === 0;

  return (
    <>
      {mode === "status" ? (
        <button
          id={descriptionId}
          type="button"
          className="-ml-1.5 mt-0.5 inline-flex max-w-full items-center gap-1.5 rounded-md px-1.5 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-muted/80 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={copy("Подключения и доступ к данным")}
          onClick={() => setOpen(true)}
        >
          <span
            className={`size-1.5 shrink-0 rounded-full ${
              !dataEnabled || noCollectionsExposed
                ? "bg-status-warn"
                : "bg-status-ok"
            }`}
            aria-hidden="true"
          />
          <span className="truncate">
            {!dataEnabled
              ? copy("Только чат · подключения")
              : noCollectionsExposed
                ? copy("Нет открытых коллекций")
                : copy("Данные и подключения")}
          </span>
          <ChevronDown
            className="size-3 shrink-0 opacity-70"
            aria-hidden="true"
          />
        </button>
      ) : mode === "label" ? (
        <Button
          variant="ghost"
          size="sm"
          className="-ml-1 text-xs text-muted-foreground"
          onClick={() => setOpen(true)}
        >
          <Plug />
          {copy("Google Drive и Sheets")}
        </Button>
      ) : (
        <AssistantIconButton
          label={copy("Подключения ассистента")}
          onClick={() => setOpen(true)}
        >
          <Plug />
        </AssistantIconButton>
      )}
      {open && (
        <EditorDialog
          open
          title={copy("Подключения ассистента")}
          onClose={() => setOpen(false)}
        >
          {() => (
            <>
              <AssistantDataControl />
              {noCollectionsExposed && (
                <div className="mb-3 flex flex-col gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-5 text-foreground">
                  <div className="flex items-start gap-2">
                    <Database
                      className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
                      aria-hidden="true"
                    />
                    <p>
                      {canManageCollections
                        ? copy(
                            "Для ассистента пока не открыта ни одна коллекция. Включите доступ ассистента в настройках нужных коллекций.",
                          )
                        : copy(
                            "У вас пока нет коллекций с открытым доступом для ассистента. Можно задавать вопросы в чате или прикреплять файлы.",
                          )}
                    </p>
                  </div>
                  {canManageCollections && (
                    <div>
                      <Button
                        asChild
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={() => setOpen(false)}
                      >
                        <Link href="/admin/collections">
                          {copy("Открыть коллекции")}
                        </Link>
                      </Button>
                    </div>
                  )}
                </div>
              )}
              <GoogleConnectionPanel />
            </>
          )}
        </EditorDialog>
      )}
    </>
  );
}
