"use client";
import { useState } from "react";
import { ChevronDown, Plug } from "lucide-react";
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
}: {
  showLabel?: boolean;
  triggerVariant?: "icon" | "label" | "status";
  dataEnabled?: boolean;
  descriptionId?: string;
}) {
  const copy = useUiCopy();
  const [open, setOpen] = useState(false);
  const mode = triggerVariant ?? (showLabel ? "label" : "icon");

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
              dataEnabled ? "bg-status-ok" : "bg-status-warn"
            }`}
            aria-hidden="true"
          />
          <span className="truncate">
            {dataEnabled
              ? copy("Данные и подключения")
              : copy("Только чат · подключения")}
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
              <GoogleConnectionPanel />
            </>
          )}
        </EditorDialog>
      )}
    </>
  );
}
