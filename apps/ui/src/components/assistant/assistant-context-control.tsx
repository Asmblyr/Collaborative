"use client";

import { Plus, X } from "lucide-react";
import { useUiCopy } from "@/lib/ui-copy";
import { contextLabel, type PageContext } from "./assistant-context-types";
import type { AssistantMessage } from "./assistant-types";
import { assistantContextState } from "./assistant-context-state";
import { AssistantContextHelp } from "./assistant-context-help";
import type { AssistantDataAccess } from "@asmblyr/quorum-contracts";

export function AssistantContextControl({
  context,
  enabled,
  onEnabledChange,
  collectionDisplayName,
  workspaceName,
  messages,
  pending,
  dataAccess,
}: {
  context: PageContext;
  enabled: boolean;
  onEnabledChange: (value: boolean) => void;
  collectionDisplayName?: (name: string) => string | undefined;
  workspaceName?: string | null;
  messages: AssistantMessage[];
  pending: boolean;
  dataAccess: AssistantDataAccess;
}) {
  const copy = useUiCopy();
  const state = assistantContextState(
    messages,
    enabled ? context : null,
    pending,
    dataAccess,
  );
  const pageLabel = contextLabel(
    context,
    collectionDisplayName,
    copy,
    dataAccess,
  );
  let detail = copy("Данные и подключения · по запросу");
  if (!dataAccess.enabled) {
    detail = copy("Доступ к данным и подключениям выключен");
  } else if (enabled) {
    detail = context.record
      ? copy("Сохранённые данные · черновик не передаётся")
      : copy("{{value0}} · работа с данными по запросу", {
          value0: workspaceName ?? copy("Все коллекции"),
        });
  }

  return (
    <div className="assistant-page-context flex min-w-0 flex-1 flex-col gap-1">
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        {enabled ? (
          <span
            data-slot="assistant-context-chip"
            className="inline-flex max-w-full items-center gap-1 rounded-md border border-primary/20 bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary"
            title={`${pageLabel} · ${detail}`}
          >
            <span className="truncate">{pageLabel}</span>
            <button
              type="button"
              className="ml-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded-sm text-primary/70 transition-colors hover:bg-primary/15 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label={copy("Не передавать контекст страницы")}
              title={copy("Не передавать контекст страницы")}
              onClick={() => onEnabledChange(false)}
            >
              <X
                className="size-3"
                aria-hidden="true"
              />
            </button>
          </span>
        ) : (
          <button
            type="button"
            data-slot="assistant-context-chip"
            className="inline-flex max-w-full items-center gap-1 rounded-md border border-dashed border-border px-2 py-0.5 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={copy("Передавать контекст страницы")}
            title={copy("Передавать контекст страницы")}
            onClick={() => onEnabledChange(true)}
          >
            <Plus
              className="size-3 shrink-0"
              aria-hidden="true"
            />
            <span className="truncate">{pageLabel}</span>
          </button>
        )}
        {!dataAccess.enabled && (
          <span className="inline-flex shrink-0 items-center rounded-md border border-status-warn-border bg-status-warn-bg px-1.5 py-0.5 text-[11px] font-medium text-status-warn-fg">
            {copy("Данные выкл")}
          </span>
        )}
        <AssistantContextHelp />
      </div>
      {state.changed && (
        <p
          role="status"
          className="text-[11px] leading-4 text-muted-foreground"
        >
          {state.activeLabel !== null ? (
            <>
              <span
                className="block truncate"
                title={state.activeLabel}
              >
                {copy("Текущий ответ: {{value0}}", {
                  value0: state.activeLabel || copy("Прежний контекст"),
                })}
              </span>
              {copy("Следующий вопрос — с новым контекстом.")}
            </>
          ) : (
            copy("Контекст изменён · для ответа используется его история.")
          )}
        </p>
      )}
    </div>
  );
}
