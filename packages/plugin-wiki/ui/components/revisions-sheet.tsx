"use client";

import { useEffect, useState } from "react";
import { RotateCcw } from "lucide-react";
import { StatusBadge } from "@asmblyr-collaborative/kit/ui/badge";
import { Button } from "@asmblyr-collaborative/kit/ui/button";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@asmblyr-collaborative/kit/ui/sheet";
import { Skeleton } from "@asmblyr-collaborative/kit/ui/skeleton";
import type { WikiRevisionSummary } from "../../shared/types.ts";

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return date.toLocaleString("ru-RU", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function RevisionsSheet({
  open,
  loading,
  revisions,
  currentVersion,
  canEdit,
  restoring,
  onOpenChange,
  onRestore,
}: {
  open: boolean;
  loading: boolean;
  revisions: WikiRevisionSummary[];
  currentVersion: number;
  canEdit: boolean;
  restoring: boolean;
  onOpenChange: (open: boolean) => void;
  onRestore: (revision: WikiRevisionSummary) => Promise<void>;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    if (open && revisions.length > 0 && !selectedId) {
      setSelectedId(revisions[0].id);
    }
    if (!open) {
      setSelectedId(null);
    }
  }, [open, revisions, selectedId]);

  const selected =
    revisions.find((item) => item.id === selectedId) ?? revisions[0] ?? null;

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
    >
      <SheetContent>
        <SheetHeader>
          <SheetTitle>История версий</SheetTitle>
        </SheetHeader>
        <SheetBody>
          {loading ? (
            <div className="space-y-2">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          ) : revisions.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              История версий пока пуста.
            </p>
          ) : (
            <div className="space-y-4">
              <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
                {revisions.map((revision) => {
                  const isSelected = selected?.id === revision.id;
                  const isCurrent = revision.version === currentVersion;
                  return (
                    <button
                      key={revision.id}
                      type="button"
                      onClick={() => setSelectedId(revision.id)}
                      className={`w-full rounded-lg border p-2.5 text-left text-xs transition-colors ${
                        isSelected
                          ? "border-primary bg-primary/5"
                          : "hover:bg-muted/60"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold">
                          v{revision.version} · {revision.title}
                        </span>
                        {isCurrent && (
                          <StatusBadge tone="ok">текущая</StatusBadge>
                        )}
                      </div>
                      <div className="mt-1 flex items-center justify-between text-muted-foreground">
                        <span>{revision.authorName || "Участник"}</span>
                        <span>{formatTimestamp(revision.createdAt)}</span>
                      </div>
                      {revision.summary && (
                        <div className="mt-1 text-muted-foreground">
                          {revision.summary}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              {selected && (
                <div className="space-y-2 border-t pt-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-medium">
                      Снимок версии v{selected.version}
                    </div>
                    {canEdit && selected.version !== currentVersion && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={restoring}
                        className="h-7 gap-1.5 text-xs"
                        onClick={() => void onRestore(selected)}
                      >
                        <RotateCcw className="size-3.5" />
                        Восстановить
                      </Button>
                    )}
                  </div>
                  <pre className="max-h-72 overflow-auto rounded-lg border bg-muted/30 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap">
                    {selected.contentMd || "—"}
                  </pre>
                </div>
              )}
            </div>
          )}
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
}
