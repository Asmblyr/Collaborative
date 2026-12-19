"use client";

import { useCallback, useEffect, useState } from "react";
import { NodeViewWrapper, type ReactNodeViewProps } from "@tiptap/react";
import {
  ExternalLink,
  Gauge,
  RefreshCw,
  Settings2,
  Trash2,
} from "lucide-react";
import { Button } from "@asmblyr-collaborative/kit/ui/button";
import { Input } from "@asmblyr-collaborative/kit/ui/input";
import { Label } from "@asmblyr-collaborative/kit/ui/label";
import {
  PluginLink,
  usePluginRouter,
} from "@asmblyr-collaborative/kit/ui/router";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@asmblyr-collaborative/kit/ui/select";
import { Skeleton } from "@asmblyr-collaborative/kit/ui/skeleton";
import type { WikiKpiBlockConfig, WikiKpiTone } from "../../shared/types.ts";
import { queryWikiBlockData } from "../api/wiki.ts";
import { InlineFilterEditor } from "./filter-editor.tsx";
import { useWikiEditorRuntime } from "./runtime-context.ts";

const TONE_CLASSES: Record<WikiKpiTone, string> = {
  neutral: "border-l-muted-foreground/40",
  info: "border-l-primary",
  ok: "border-l-emerald-500",
  warn: "border-l-amber-500",
  crit: "border-l-destructive",
};

const TONE_LABELS: Array<{ value: WikiKpiTone; label: string }> = [
  { value: "neutral", label: "Нейтральный" },
  { value: "info", label: "Акцент" },
  { value: "ok", label: "Успех" },
  { value: "warn", label: "Внимание" },
  { value: "crit", label: "Критичный" },
];

export function KpiBlockView(props: ReactNodeViewProps) {
  const { request, collections, editable } = useWikiEditorRuntime();
  const router = usePluginRouter();
  const config = (props.node.attrs.config ?? {
    title: "Метрика",
    collection: "",
    tone: "info",
  }) as WikiKpiBlockConfig;

  const [settingsOpen, setSettingsOpen] = useState(
    () => editable && !config.collection,
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [total, setTotal] = useState<string | null>(null);

  const collectionMeta = collections.find(
    (entry) => entry.name === config.collection,
  );
  const tone: WikiKpiTone = config.tone ?? "info";

  const updateConfig = (patch: Partial<WikiKpiBlockConfig>) => {
    props.updateAttributes({ config: { ...config, ...patch } });
  };

  const loadData = useCallback(async () => {
    if (!config.collection) {
      setTotal(null);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await queryWikiBlockData(request, {
        kind: "kpi",
        config,
      });
      if (result.kind === "kpi") {
        setTotal(result.total);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Не удалось загрузить метрику.",
      );
      setTotal(null);
    } finally {
      setLoading(false);
    }
  }, [config, request]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  return (
    <NodeViewWrapper
      className={`my-4 overflow-hidden rounded-xl border border-l-4 bg-card text-card-foreground shadow-xs ${TONE_CLASSES[tone]}`}
      contentEditable={false}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 p-4">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <Gauge className="size-3.5" />
            <span className="truncate">{config.title || "Метрика"}</span>
          </div>
          {loading && total === null ? (
            <Skeleton className="h-9 w-24" />
          ) : error ? (
            <p className="text-xs text-destructive">{error}</p>
          ) : (
            <div className="text-3xl font-semibold tracking-tight tabular-nums">
              {total ?? "—"}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {config.subtitle && <span>{config.subtitle}</span>}
            {config.collection && (
              <PluginLink
                href={router.linkToCollection(config.collection)}
                className="inline-flex items-center gap-1 hover:text-primary hover:underline"
              >
                <span>{collectionMeta?.displayName || config.collection}</span>
                <ExternalLink className="size-3" />
              </PluginLink>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1">
          {config.collection && (
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              title="Обновить метрику"
              aria-label="Обновить метрику"
              onClick={() => void loadData()}
            >
              <RefreshCw
                className={`size-3.5 ${loading ? "animate-spin" : ""}`}
              />
            </Button>
          )}
          {editable && (
            <>
              <Button
                type="button"
                size="sm"
                variant={settingsOpen ? "secondary" : "ghost"}
                className="h-7 gap-1 px-2 text-xs"
                onClick={() => setSettingsOpen((prev) => !prev)}
              >
                <Settings2 className="size-3.5" />
                Настроить
              </Button>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                className="text-muted-foreground hover:text-destructive"
                title="Удалить блок"
                aria-label="Удалить блок"
                onClick={() => props.deleteNode()}
              >
                <Trash2 className="size-3.5" />
              </Button>
            </>
          )}
        </div>
      </div>

      {editable && settingsOpen && (
        <div className="space-y-3 border-t bg-muted/20 p-3.5 text-xs">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Коллекция</Label>
              <Select
                value={config.collection || "__empty__"}
                onValueChange={(value) => {
                  const next = value === "__empty__" ? "" : value;
                  const nextMeta = collections.find((c) => c.name === next);
                  updateConfig({
                    collection: next,
                    title:
                      config.title && config.title !== "Метрика"
                        ? config.title
                        : nextMeta?.displayName || "Метрика",
                    filter: null,
                  });
                }}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="Выберите коллекцию" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__empty__">Выберите коллекцию</SelectItem>
                  {collections.map((col) => (
                    <SelectItem
                      key={col.name}
                      value={col.name}
                    >
                      {col.displayName} ({col.name})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Акцент</Label>
              <Select
                value={tone}
                onValueChange={(value) =>
                  updateConfig({ tone: value as WikiKpiTone })
                }
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TONE_LABELS.map((entry) => (
                    <SelectItem
                      key={entry.value}
                      value={entry.value}
                    >
                      {entry.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Заголовок</Label>
              <Input
                value={config.title ?? ""}
                placeholder="Например: Открытые тикеты"
                className="h-8 text-xs"
                onChange={(event) =>
                  updateConfig({ title: event.target.value })
                }
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">
                Подпись (опционально)
              </Label>
              <Input
                value={config.subtitle ?? ""}
                placeholder="Например: по вашим правам доступа"
                className="h-8 text-xs"
                onChange={(event) =>
                  updateConfig({ subtitle: event.target.value })
                }
              />
            </div>
          </div>

          {collectionMeta && (
            <InlineFilterEditor
              fields={collectionMeta.fields}
              filter={config.filter}
              onChange={(filter) => updateConfig({ filter })}
            />
          )}
        </div>
      )}
    </NodeViewWrapper>
  );
}
