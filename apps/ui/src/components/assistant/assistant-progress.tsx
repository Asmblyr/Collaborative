"use client";

import { useEffect, useState } from "react";
import { ChevronRight, Square } from "lucide-react";
import type {
  AssistantActivity,
  AssistantProgress as Progress,
  AssistantTurnSummary,
} from "@asmblyr/quorum-contracts";
import { Button } from "@asmblyr/quorum-kit/ui/button";
import { useUiCopy } from "@/lib/ui-copy";
import { AssistantUsageSummary } from "./assistant-usage-summary";
import { AssistantMessageContent } from "./assistant-message-content";
import { normalizeStreamingMarkdown } from "./assistant-markdown-preview";

export function AssistantLiveStatus({
  startedAt,
  progress,
  stopping,
  onStop,
}: {
  startedAt?: number;
  progress: Progress | null;
  stopping: boolean;
  onStop: () => void;
}) {
  const copy = useUiCopy();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.floor((now - (startedAt ?? now)) / 1000));

  return (
    <div
      data-slot="assistant-live-status"
      className="flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-muted/40 px-2.5 py-1.5 text-xs leading-5 text-muted-foreground"
    >
      <div className="flex min-w-0 items-center gap-2">
        <span
          aria-hidden="true"
          className="size-1.5 shrink-0 rounded-full bg-primary motion-safe:animate-pulse motion-reduce:animate-none"
        />
        <p
          role="status"
          aria-live="polite"
          className="truncate motion-safe:animate-pulse motion-reduce:animate-none"
        >
          {stopping
            ? copy("Останавливаю запрос…")
            : copy(progress?.label ?? "Подключаюсь…")}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <span className="tabular-nums text-[11px] text-muted-foreground/80">
          {copy("Работает уже {{value0}} с", { value0: seconds })}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          disabled={stopping}
          onClick={onStop}
          aria-label={copy("Остановить запрос")}
        >
          <Square className="size-3" />
        </Button>
      </div>
    </div>
  );
}

export function AssistantProgress({
  activity = [],
  draft = "",
  working,
  summary,
}: {
  activity?: AssistantActivity[];
  draft?: string;
  working: boolean;
  summary?: AssistantTurnSummary;
}) {
  const copy = useUiCopy();
  const seconds = Math.round((summary?.durationMs ?? 0) / 1000);
  const previewDraft = draft ? normalizeStreamingMarkdown(draft) : "";

  if (working) {
    const notes = activity.filter((entry) => entry.kind === "note");
    if (!notes.length && !previewDraft) {
      return null;
    }
    return (
      <div className="space-y-3 border-l pl-3 text-xs leading-5 text-muted-foreground">
        {notes.map((note, index) => (
          <AssistantMessageContent
            key={index}
            content={note.text}
            compact
          />
        ))}
        {previewDraft && (
          <div className="max-h-28 overflow-hidden [mask-image:linear-gradient(to_bottom,black_75%,transparent)]">
            <AssistantMessageContent
              content={previewDraft}
              compact
            />
          </div>
        )}
      </div>
    );
  }
  if (!activity.length && !previewDraft && !summary) {
    return null;
  }
  return (
    <details className="group/work text-xs leading-5 text-muted-foreground">
      <summary className="flex w-fit cursor-pointer list-none items-center gap-1.5 rounded-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-3 transition-transform group-open/work:rotate-90 motion-reduce:transition-none" />
        <span>
          {copy("Ход работы")}
          {summary && ` · ${seconds} ${copy("с")}`}
        </span>
      </summary>
      <div className="mt-3 max-h-64 space-y-3 overflow-y-auto border-l pl-3">
        {activity.map((entry, index) =>
          entry.kind === "status" ? (
            <p key={index}>{copy(entry.text)}</p>
          ) : (
            <AssistantMessageContent
              key={index}
              content={entry.text}
              compact
            />
          ),
        )}
        {previewDraft && (
          <AssistantMessageContent
            content={previewDraft}
            compact
          />
        )}
        {summary && (
          <div className="border-t pt-3">
            <AssistantUsageSummary summary={summary} />
          </div>
        )}
      </div>
    </details>
  );
}
