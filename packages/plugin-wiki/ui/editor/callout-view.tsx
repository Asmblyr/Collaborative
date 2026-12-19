"use client";

import {
  NodeViewContent,
  NodeViewWrapper,
  type ReactNodeViewProps,
} from "@tiptap/react";
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { Button } from "@asmblyr-collaborative/kit/ui/button";
import type { WikiCalloutTone } from "../../shared/types.ts";
import { useWikiEditorRuntime } from "./runtime-context.ts";

const TONE_META: Record<
  WikiCalloutTone,
  {
    label: string;
    icon: typeof Info;
    classes: string;
    accent: string;
  }
> = {
  info: {
    label: "Заметка",
    icon: Info,
    classes: "border-primary/30 bg-primary/5",
    accent: "text-primary",
  },
  ok: {
    label: "Совет",
    icon: CheckCircle2,
    classes: "border-emerald-500/30 bg-emerald-500/5",
    accent: "text-emerald-600 dark:text-emerald-400",
  },
  warn: {
    label: "Важно",
    icon: AlertTriangle,
    classes: "border-amber-500/40 bg-amber-500/10",
    accent: "text-amber-700 dark:text-amber-400",
  },
  crit: {
    label: "Риск",
    icon: ShieldAlert,
    classes: "border-destructive/40 bg-destructive/5",
    accent: "text-destructive",
  },
};

const TONES: WikiCalloutTone[] = ["info", "ok", "warn", "crit"];

export function CalloutView(props: ReactNodeViewProps) {
  const { editable } = useWikiEditorRuntime();
  const rawTone = String(props.node.attrs.tone ?? "info") as WikiCalloutTone;
  const tone: WikiCalloutTone = rawTone in TONE_META ? rawTone : "info";
  const meta = TONE_META[tone];
  const Icon = meta.icon;

  return (
    <NodeViewWrapper className={`my-4 rounded-xl border p-3.5 ${meta.classes}`}>
      <div
        className="mb-1.5 flex flex-wrap items-center justify-between gap-2"
        contentEditable={false}
      >
        <div
          className={`flex items-center gap-1.5 text-xs font-semibold ${meta.accent}`}
        >
          <Icon className="size-4" />
          <span>{meta.label}</span>
        </div>
        {editable && (
          <div className="flex items-center gap-1">
            {TONES.map((entry) => (
              <button
                key={entry}
                type="button"
                onClick={() => props.updateAttributes({ tone: entry })}
                className={`rounded px-1.5 py-0.5 text-[11px] transition-colors ${
                  entry === tone
                    ? "bg-background font-medium text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {TONE_META[entry].label}
              </button>
            ))}
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              className="size-6 text-muted-foreground hover:text-destructive"
              title="Удалить выноску"
              aria-label="Удалить выноску"
              onClick={() => props.deleteNode()}
            >
              <Trash2 className="size-3" />
            </Button>
          </div>
        )}
      </div>
      <NodeViewContent className="text-sm leading-relaxed [&>p]:my-1" />
    </NodeViewWrapper>
  );
}
