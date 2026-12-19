"use client";

import { useCallback, useEffect, useState } from "react";
import { NodeViewWrapper, type ReactNodeViewProps } from "@tiptap/react";
import {
  ExternalLink,
  RefreshCw,
  Settings2,
  Table2,
  Trash2,
} from "lucide-react";
import { Badge } from "@asmblyr-collaborative/kit/ui/badge";
import { Button } from "@asmblyr-collaborative/kit/ui/button";
import { Checkbox } from "@asmblyr-collaborative/kit/ui/checkbox";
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
import type { WikiTableBlockConfig } from "../../shared/types.ts";
import { queryWikiBlockData } from "../api/wiki.ts";
import { InlineFilterEditor } from "./filter-editor.tsx";
import { useWikiEditorRuntime } from "./runtime-context.ts";

function formatCell(value: unknown): string {
  if (value === null || value === undefined || value === "") {
    return "—";
  }
  if (typeof value === "boolean") {
    return value ? "Да" : "Нет";
  }
  if (typeof value === "object") {
    return JSON.stringify(value).slice(0, 80);
  }
  return String(value);
}

export function TableBlockView(props: ReactNodeViewProps) {
  const { request, collections, editable } = useWikiEditorRuntime();
  const router = usePluginRouter();
  const config = (props.node.attrs.config ?? {
    collection: "",
    limit: 20,
    direction: "desc",
  }) as WikiTableBlockConfig;

  const [settingsOpen, setSettingsOpen] = useState(
    () => editable && !config.collection,
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<{
    total: string;
    rows: Record<string, unknown>[];
    labels: Record<string, string>;
    fields: string[];
  } | null>(null);

  const collectionMeta = collections.find(
    (entry) => entry.name === config.collection,
  );
  const pkField = collectionMeta?.primaryKey || "id";

  const updateConfig = (patch: Partial<WikiTableBlockConfig>) => {
    props.updateAttributes({ config: { ...config, ...patch } });
  };

  const loadData = useCallback(async () => {
    if (!config.collection) {
      setData(null);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await queryWikiBlockData(request, {
        kind: "table",
        config,
      });
      if (result.kind === "table") {
        setData({
          total: result.total,
          rows: result.rows,
          labels: result.labels,
          fields: result.fields,
        });
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Не удалось загрузить таблицу.",
      );
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [config, request]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const fieldLabel = (name: string) =>
    collectionMeta?.fields.find((field) => field.name === name)?.presentation
      ?.label || name;

  const selectedFields = config.fields ?? [];

  function toggleField(name: string) {
    const next = selectedFields.includes(name)
      ? selectedFields.filter((entry) => entry !== name)
      : [...selectedFields, name];
    updateConfig({ fields: next.length > 0 ? next : undefined });
  }

  return (
    <NodeViewWrapper
      className="my-4 overflow-hidden rounded-xl border bg-card text-card-foreground shadow-xs"
      contentEditable={false}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-3.5 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <Table2 className="size-4 shrink-0 text-primary" />
          <span className="truncate text-sm font-medium">
            {config.title ||
              collectionMeta?.displayName ||
              config.collection ||
              "Таблица из коллекции"}
          </span>
          {data && (
            <Badge
              variant="secondary"
              className="tabular-nums text-[11px]"
            >
              {data.total}
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-1">
          {config.collection && (
            <>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                title="Обновить данные"
                aria-label="Обновить данные"
                onClick={() => void loadData()}
              >
                <RefreshCw
                  className={`size-3.5 ${loading ? "animate-spin" : ""}`}
                />
              </Button>
              <PluginLink
                href={router.linkToCollection(config.collection)}
                className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <span>Открыть</span>
                <ExternalLink className="size-3" />
              </PluginLink>
            </>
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
        <div className="space-y-3 border-b bg-muted/20 p-3.5 text-xs">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Коллекция</Label>
              <Select
                value={config.collection || "__empty__"}
                onValueChange={(value) => {
                  const next = value === "__empty__" ? "" : value;
                  updateConfig({
                    collection: next,
                    fields: undefined,
                    sort: undefined,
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
              <Label className="text-xs text-muted-foreground">
                Заголовок блока
              </Label>
              <Input
                value={config.title ?? ""}
                placeholder={
                  collectionMeta?.displayName || "Например: Активные задачи"
                }
                className="h-8 text-xs"
                onChange={(event) =>
                  updateConfig({ title: event.target.value })
                }
              />
            </div>
          </div>

          {collectionMeta && (
            <>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">
                  Видимые поля (если ничего не выбрано — все доступные)
                </Label>
                <div className="flex flex-wrap gap-2">
                  {collectionMeta.fields.map((field) => {
                    const checked = selectedFields.includes(field.name);
                    return (
                      <label
                        key={field.name}
                        className="flex cursor-pointer items-center gap-1.5 rounded-md border bg-background px-2 py-1 text-xs"
                      >
                        <Checkbox
                          checked={checked}
                          onCheckedChange={() => toggleField(field.name)}
                        />
                        <span>{field.presentation?.label || field.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">
                    Сортировка
                  </Label>
                  <Select
                    value={config.sort ?? "__default__"}
                    onValueChange={(value) =>
                      updateConfig({
                        sort: value === "__default__" ? undefined : value,
                      })
                    }
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__default__">По умолчанию</SelectItem>
                      {collectionMeta.fields.map((field) => (
                        <SelectItem
                          key={field.name}
                          value={field.name}
                        >
                          {field.presentation?.label || field.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">
                    Порядок
                  </Label>
                  <Select
                    value={config.direction ?? "desc"}
                    onValueChange={(value) =>
                      updateConfig({
                        direction: value === "asc" ? "asc" : "desc",
                      })
                    }
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="desc">По убыванию</SelectItem>
                      <SelectItem value="asc">По возрастанию</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">
                    Лимит строк
                  </Label>
                  <Input
                    type="number"
                    min={1}
                    max={50}
                    value={config.limit ?? 20}
                    className="h-8 text-xs"
                    onChange={(event) => {
                      const next = Number(event.target.value);
                      if (Number.isFinite(next)) {
                        updateConfig({
                          limit: Math.min(50, Math.max(1, Math.trunc(next))),
                        });
                      }
                    }}
                  />
                </div>
              </div>

              <InlineFilterEditor
                fields={collectionMeta.fields}
                filter={config.filter}
                onChange={(filter) => updateConfig({ filter })}
              />
            </>
          )}
        </div>
      )}

      <div className="p-0">
        {!config.collection && (
          <div className="px-4 py-6 text-center text-sm text-muted-foreground">
            Выберите коллекцию в настройках блока выше, чтобы вывести живую
            таблицу.
          </div>
        )}
        {config.collection && loading && !data && (
          <div className="space-y-2 p-4">
            <Skeleton className="h-6 w-full" />
            <Skeleton className="h-6 w-5/6" />
            <Skeleton className="h-6 w-4/6" />
          </div>
        )}
        {config.collection && error && (
          <div className="px-4 py-4 text-sm text-destructive">{error}</div>
        )}
        {config.collection && data && !error && data.rows.length === 0 && (
          <div className="px-4 py-6 text-center text-sm text-muted-foreground">
            Записей по текущим условиям и правам доступа не найдено.
          </div>
        )}
        {config.collection && data && !error && data.rows.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-muted/25 text-muted-foreground">
                <tr>
                  {data.fields.map((field) => (
                    <th
                      key={field}
                      className="whitespace-nowrap px-3.5 py-2 font-medium"
                    >
                      {fieldLabel(field)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {data.rows.map((row, rowIndex) => {
                  const rowId = String(row[pkField] ?? row.id ?? rowIndex);
                  const rowLabel = data.labels[rowId];
                  return (
                    <tr
                      key={rowId}
                      className="transition-colors hover:bg-muted/20"
                    >
                      {data.fields.map((field, colIndex) => (
                        <td
                          key={field}
                          className="max-w-64 truncate px-3.5 py-2"
                        >
                          {colIndex === 0 && row[pkField] !== undefined ? (
                            <PluginLink
                              href={router.linkToCollection(
                                config.collection,
                                String(row[pkField]),
                              )}
                              className="font-medium text-primary hover:underline"
                            >
                              {rowLabel && field === pkField
                                ? rowLabel
                                : formatCell(row[field])}
                            </PluginLink>
                          ) : (
                            formatCell(row[field])
                          )}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </NodeViewWrapper>
  );
}
