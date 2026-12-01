"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Puzzle, Search, SlidersHorizontal } from "lucide-react";
import { Button } from "@asmblyr-collaborative/kit/ui/button";
import { useTranslations } from "@asmblyr-collaborative/kit/ui/i18n";
import { Input } from "@asmblyr-collaborative/kit/ui/input";
import { PageHeader } from "@/components/layout/page-header";
import { SettingsReadOnlyNotice } from "@/components/admin/settings/read-only-notice";
import { Badge } from "@asmblyr-collaborative/kit/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PluginEditorDialog } from "./plugin-editor-dialog";
import { NavigationSettingsPanel } from "./navigation-settings-panel";
import {
  initialNavigationSettings,
  type ExtensionEntry,
  type NavigationSettings,
} from "@asmblyr-collaborative/contracts";
import type { PluginSettingsEntry } from "./types";
import { useUiCopy } from "@/lib/ui-copy";
import { cn } from "@/lib/utils";

export function PluginsWorkspace({
  readOnly = false,
  plugins,
  registry,
  initialNavigation = initialNavigationSettings,
  collections = [],
  initialTab = "packages",
}: {
  readOnly?: boolean;
  plugins: PluginSettingsEntry[];
  registry: ExtensionEntry[];
  initialNavigation?: NavigationSettings;
  collections?: { name: string; displayName?: string | null }[];
  initialTab?: "packages" | "navigation";
}) {
  const copy = useUiCopy();
  const { translate, locale } = useTranslations();
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<"packages" | "navigation">(
    initialTab,
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [category, setCategory] = useState("");
  const [sort, setSort] = useState<"title" | "version" | "status">("title");

  const rows = registry;
  const selection = rows.find((entry) => entry.id === selectedId) ?? null;
  const categories = [
    ...new Set(
      rows.flatMap((entry) => (entry.category ? [entry.category] : [])),
    ),
  ].sort();
  const visible = useMemo(
    () =>
      rows
        .filter(
          (entry) =>
            !search ||
            `${entry.title} ${entry.packageName} ${entry.description ?? ""}`
              .toLowerCase()
              .includes(search.toLowerCase()),
        )
        .filter((entry) => !status || entry.status === status)
        .filter((entry) => !category || entry.category === category)
        .sort((left, right) =>
          String(left[sort]).localeCompare(String(right[sort]), undefined, {
            numeric: sort === "version",
          }),
        ),
    [rows, search, status, category, sort],
  );
  const counts = {
    installed: rows.length,
    active: rows.filter((entry) => entry.loaded).length,
    disabled: rows.filter((entry) => entry.status === "disabled").length,
    failed: rows.filter((entry) =>
      ["incompatible", "failed"].includes(entry.status),
    ).length,
  };

  return (
    <section className="space-y-6">
      <PageHeader
        title={copy("Расширения")}
        description={copy(
          "Установленные доверенные пакеты, их состояние, зависимости и разрешения.",
        )}
      />
      <SettingsReadOnlyNotice readOnly={readOnly} />
      <div
        role="tablist"
        aria-label={
          locale === "ru"
            ? "Разделы настроек расширений"
            : "Extension settings sections"
        }
        className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/50 p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "packages"}
          onClick={() => setActiveTab("packages")}
          className={cn(
            "inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-colors",
            activeTab === "packages"
              ? "bg-background text-foreground shadow-xs"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          <Puzzle
            className="size-3.5"
            aria-hidden="true"
          />
          <span>
            {locale === "ru" ? "Установленные пакеты" : "Installed packages"}
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "navigation"}
          onClick={() => setActiveTab("navigation")}
          className={cn(
            "inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition-colors",
            activeTab === "navigation"
              ? "bg-background text-foreground shadow-xs"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          <SlidersHorizontal
            className="size-3.5"
            aria-hidden="true"
          />
          <span>
            {locale === "ru" ? "Навигация и меню" : "Navigation & menu"}
          </span>
        </button>
      </div>

      {activeTab === "navigation" ? (
        <NavigationSettingsPanel
          readOnly={readOnly}
          initial={initialNavigation}
          collections={collections}
        />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {(
              [
                ["Установлено", counts.installed],
                ["Активно", counts.active],
                ["Отключено", counts.disabled],
                ["Проблемы", counts.failed],
              ] as const
            ).map(([label, count]) => (
              <div
                key={label}
                className="rounded-xl border p-4"
              >
                <p className="text-xs text-muted-foreground">{copy(label)}</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums">
                  {count}
                </p>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-3">
            <label className="relative min-w-52 flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <span className="sr-only">{copy("Поиск расширений")}</span>
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={copy("Поиск расширений")}
                className="pl-9"
              />
            </label>
            <label
              className="sr-only"
              htmlFor="extension-status"
            >
              {copy("Статус")}
            </label>
            <select
              id="extension-status"
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              className="rounded-md border bg-background px-3 text-sm"
            >
              <option value="">{copy("Все статусы")}</option>
              <option value="healthy">{copy("Активно")}</option>
              <option value="disabled">{copy("Отключено")}</option>
              <option value="restart_required">
                {copy("Нужен перезапуск")}
              </option>
              <option value="incompatible">{copy("Проблемы")}</option>
              <option value="failed">{copy("Ошибка запуска")}</option>
            </select>
            {categories.length > 0 && (
              <>
                <label
                  className="sr-only"
                  htmlFor="extension-category"
                >
                  {copy("Категория")}
                </label>
                <select
                  id="extension-category"
                  value={category}
                  onChange={(event) => setCategory(event.target.value)}
                  className="rounded-md border bg-background px-3 text-sm"
                >
                  <option value="">{copy("Все категории")}</option>
                  {categories.map((value) => (
                    <option
                      key={value}
                      value={value}
                    >
                      {value}
                    </option>
                  ))}
                </select>
              </>
            )}
            <label
              className="sr-only"
              htmlFor="extension-sort"
            >
              {copy("Сортировка")}
            </label>
            <select
              id="extension-sort"
              value={sort}
              onChange={(event) =>
                setSort(event.target.value as "title" | "version" | "status")
              }
              className="rounded-md border bg-background px-3 text-sm"
            >
              <option value="title">{copy("По названию")}</option>
              <option value="version">{copy("По версии")}</option>
              <option value="status">{copy("По статусу")}</option>
            </select>
          </div>
          {visible.length ? (
            <div className="overflow-x-auto rounded-xl border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{copy("Расширение")}</TableHead>
                    <TableHead>{copy("Версия")}</TableHead>
                    <TableHead>{copy("Статус")}</TableHead>
                    <TableHead>{copy("Требуется")}</TableHead>
                    <TableHead>{copy("В процессе")}</TableHead>
                    <TableHead>{copy("Издатель")}</TableHead>
                    <TableHead>
                      <span className="sr-only">{copy("Открыть")}</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visible.map((entry) => (
                    <TableRow key={entry.id}>
                      <TableCell>
                        <Button
                          type="button"
                          variant="link"
                          className="h-auto max-w-full justify-start p-0 text-left font-medium"
                          onClick={() => setSelectedId(entry.id)}
                        >
                          <Puzzle
                            className="mr-2 size-4 shrink-0"
                            aria-hidden="true"
                          />
                          {entry.namespace
                            ? translate(
                                `plugin.${entry.namespace}`,
                                "settings.title",
                                entry.title,
                              )
                            : entry.title}
                        </Button>
                        <p className="mt-1 max-w-md truncate text-xs text-muted-foreground">
                          {entry.description ?? entry.packageName}
                        </p>
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {entry.version}
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary">
                          {copy(
                            entry.status === "restart_required"
                              ? "Нужен перезапуск"
                              : entry.status === "disabled"
                                ? "Отключено"
                                : entry.status === "incompatible"
                                  ? "Проблемы"
                                  : entry.status === "failed"
                                    ? "Ошибка запуска"
                                    : "Активно",
                          )}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {copy(
                          entry.desiredState === "enabled"
                            ? "Включено"
                            : "Отключено",
                        )}
                      </TableCell>
                      <TableCell>
                        {copy(
                          entry.actualState === "enabled"
                            ? "Активно"
                            : entry.actualState === "failed"
                              ? "Ошибка"
                              : "Неактивно",
                        )}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {entry.publisher?.name ?? "—"}
                      </TableCell>
                      <TableCell>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={copy("Открыть расширение {{value0}}", {
                            value0: entry.title,
                          })}
                          onClick={() => setSelectedId(entry.id)}
                        >
                          <ArrowUpRight className="size-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
              {copy(
                rows.length
                  ? "Расширения не найдены."
                  : "Нет настроенных расширений.",
              )}
            </p>
          )}
          <PluginEditorDialog
            key={selectedId ?? "closed"}
            readOnly={readOnly}
            entry={selection}
            dependents={
              selection
                ? rows
                    .filter(
                      (candidate) =>
                        candidate.desiredState === "enabled" &&
                        Object.hasOwn(
                          candidate.dependencies,
                          selection.packageName,
                        ),
                    )
                    .map((candidate) => candidate.title)
                : []
            }
            plugin={
              plugins.find(
                (plugin) => plugin.name === selection?.packageName,
              ) ?? null
            }
            onClose={() => setSelectedId(null)}
            onEntryChange={() => router.refresh()}
            onSettingsChange={() => router.refresh()}
          />
        </>
      )}
    </section>
  );
}
