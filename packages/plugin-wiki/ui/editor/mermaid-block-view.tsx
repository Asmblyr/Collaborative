"use client";

import { NodeViewWrapper, type ReactNodeViewProps } from "@tiptap/react";
import { GitBranch, Trash2 } from "lucide-react";
import { Button } from "@asmblyr-collaborative/kit/ui/button";
import { CopyButton } from "@asmblyr-collaborative/kit/ui/copy-button";
import { Textarea } from "@asmblyr-collaborative/kit/ui/textarea";
import { useWikiEditorRuntime } from "./runtime-context.ts";

export function MermaidBlockView(props: ReactNodeViewProps) {
  const { editable } = useWikiEditorRuntime();
  const code = String(props.node.attrs.code ?? "");

  return (
    <NodeViewWrapper
      className="my-4 overflow-hidden rounded-xl border bg-muted/30"
      contentEditable={false}
    >
      <div className="flex items-center justify-between border-b bg-muted/50 px-3 py-1.5">
        <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
          <GitBranch className="size-3.5 text-primary" />
          <span>Диаграмма Mermaid</span>
        </div>
        <div className="flex items-center gap-1">
          <CopyButton
            value={code}
            label="Копировать"
          />
          {editable && (
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              className="text-muted-foreground hover:text-destructive"
              title="Удалить диаграмму"
              aria-label="Удалить диаграмму"
              onClick={() => props.deleteNode()}
            >
              <Trash2 className="size-3.5" />
            </Button>
          )}
        </div>
      </div>
      {editable ? (
        <div className="p-2">
          <Textarea
            value={code}
            rows={Math.max(4, Math.min(16, code.split("\n").length + 1))}
            placeholder={"flowchart LR\n  A[Идея] --> B[MVP]\n  B --> C[Релиз]"}
            className="resize-y border-0 bg-background font-mono text-xs leading-relaxed shadow-none focus-visible:ring-1"
            onChange={(event) =>
              props.updateAttributes({ code: event.target.value })
            }
          />
        </div>
      ) : (
        <pre className="overflow-x-auto p-3.5 font-mono text-xs leading-relaxed text-foreground">
          <code>{code || "—"}</code>
        </pre>
      )}
    </NodeViewWrapper>
  );
}
