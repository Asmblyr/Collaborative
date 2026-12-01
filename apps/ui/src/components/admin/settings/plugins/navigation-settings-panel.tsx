"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  LayoutGrid,
  PanelLeft,
  PanelTop,
  RotateCcw,
  Save,
  SlidersHorizontal,
} from "lucide-react";
import {
  type CollectionIconStyle,
  type ExtensionNavMode,
  type ExtensionPageNavOverride,
  type ExtensionPagePlacement,
  type NavigationSettings,
} from "@asmblyr-collaborative/contracts";
import { Button } from "@asmblyr-collaborative/kit/ui/button";
import { Input } from "@asmblyr-collaborative/kit/ui/input";
import { Label } from "@asmblyr-collaborative/kit/ui/label";
import { useTranslations } from "@asmblyr-collaborative/kit/ui/i18n";
import { usePluginPages } from "@/components/plugins/registry";
import { useWorkspace } from "@/components/workspaces/workspace-provider";
import { useNavigationSettings } from "@/components/layout/navigation-settings-provider";
import {
  AppIconBadge,
  CURATED_ICON_NAMES,
  CollectionIconBadge,
  resolveCollectionVisual,
} from "@/components/layout/lucide-icon";
import { requestJson } from "@/lib/http-request";
import { cn } from "@/lib/utils";

interface CollectionIconSummary {
  name: string;
  displayName?: string | null;
  icon?: string | null;
}

const MODE_OPTIONS: readonly {
  id: ExtensionNavMode;
  icon: typeof SlidersHorizontal;
  ruTitle: string;
  enTitle: string;
  ruDesc: string;
  enDesc: string;
}[] = [
  {
    id: "switcher",
    icon: SlidersHorizontal,
    ruTitle: "Единый Switcher",
    enTitle: "Unified Switcher",
    ruDesc: "В верхнем селекторе сайдбара вместе с рабочими пространствами.",
    enDesc: "Inside the top sidebar selector alongside workspaces.",
  },
  {
    id: "topbar",
    icon: PanelTop,
    ruTitle: "Вкладки в шапке",
    enTitle: "Top Header Tabs",
    ruDesc: "Горизонтальные вкладки в шапке: Данные и приложения в 1 клик.",
    enDesc: "Horizontal pill tabs in the top bar for instant switching.",
  },
  {
    id: "launcher",
    icon: LayoutGrid,
    ruTitle: "Лаунчер ⊞",
    enTitle: "App Launcher ⊞",
    ruDesc: "Компактная кнопка-сетка в шапке; сайдбар полностью под данные.",
    enDesc: "Compact grid button in the header; sidebar stays pure data.",
  },
  {
    id: "sidebar",
    icon: PanelLeft,
    ruTitle: "В боковом меню",
    enTitle: "Sidebar Section",
    ruDesc: "Классический список приложений внутри бокового меню.",
    enDesc: "Classic apps list directly inside the left sidebar.",
  },
];

const PLACEMENT_OPTIONS: readonly {
  value: ExtensionPagePlacement;
  ru: string;
  en: string;
}[] = [
  {
    value: "default",
    ru: "По умолчанию (глобальный режим)",
    en: "Default (global mode)",
  },
  { value: "switcher", ru: "В Switcher", en: "In Switcher" },
  { value: "topbar", ru: "Закрепить в шапке", en: "Pin to Header Tabs" },
  { value: "launcher", ru: "В лаунчере ⊞", en: "In Launcher ⊞" },
  { value: "sidebar", ru: "В боковом меню", en: "In Sidebar" },
  {
    value: "hidden",
    ru: "Скрыть из меню (доступно через ⌘K и URL)",
    en: "Hide from menu (URL & ⌘K only)",
  },
];

function cloneSettings(source: NavigationSettings): NavigationSettings {
  return {
    extensionMode: source.extensionMode,
    iconStyle: source.iconStyle,
    extensions: Object.fromEntries(
      Object.entries(source.extensions).map(([key, value]) => [
        key,
        {
          ...value,
          ...(value.workspaces ? { workspaces: [...value.workspaces] } : {}),
        },
      ]),
    ),
    collectionIcons: { ...source.collectionIcons },
  };
}

function cleanOverride(
  entry: ExtensionPageNavOverride,
): ExtensionPageNavOverride | null {
  const next: ExtensionPageNavOverride = {};
  if (entry.placement && entry.placement !== "default") {
    next.placement = entry.placement;
  }
  if (typeof entry.order === "number" && Number.isInteger(entry.order)) {
    next.order = entry.order;
  }
  if (entry.workspaces && entry.workspaces.length > 0) {
    next.workspaces = entry.workspaces;
  }
  if (entry.label?.trim()) {
    next.label = entry.label.trim();
  }
  if (entry.icon?.trim()) {
    next.icon = entry.icon.trim();
  }
  return Object.keys(next).length > 0 ? next : null;
}

export function NavigationSettingsPanel({
  readOnly = false,
  initial,
  collections = [],
}: {
  readOnly?: boolean;
  initial: NavigationSettings;
  collections?: readonly CollectionIconSummary[];
}) {
  const { locale } = useTranslations();
  const ru = locale === "ru";
  const router = useRouter();
  const pluginPages = usePluginPages();
  const workspaceState = useWorkspace();
  const { setSettings: applyGlobalSettings } = useNavigationSettings();

  const [saved, setSaved] = useState<NavigationSettings>(() =>
    cloneSettings(initial),
  );
  const [draft, setDraft] = useState<NavigationSettings>(() =>
    cloneSettings(initial),
  );
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showCollections, setShowCollections] = useState(false);

  const workspaces = workspaceState?.workspaces ?? [];

  const orderedPages = useMemo(() => {
    return [...pluginPages].sort((a, b) => {
      const orderA = draft.extensions[a.href]?.order ?? a.order ?? 1000;
      const orderB = draft.extensions[b.href]?.order ?? b.order ?? 1000;
      if (orderA !== orderB) return orderA - orderB;
      return a.title.localeCompare(b.title);
    });
  }, [pluginPages, draft.extensions]);

  const dirty = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(saved),
    [draft, saved],
  );

  function patchExtension(
    href: string,
    patch: Partial<ExtensionPageNavOverride>,
  ) {
    setStatus(null);
    setError(null);
    setDraft((prev) => {
      const current = prev.extensions[href] ?? {};
      const merged = cleanOverride({ ...current, ...patch });
      const nextExtensions = { ...prev.extensions };
      if (merged) {
        nextExtensions[href] = merged;
      } else {
        delete nextExtensions[href];
      }
      return { ...prev, extensions: nextExtensions };
    });
  }

  function movePage(index: number, direction: -1 | 1) {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= orderedPages.length) return;
    const reordered = [...orderedPages];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIndex, 0, moved);
    setStatus(null);
    setError(null);
    setDraft((prev) => {
      const nextExtensions = { ...prev.extensions };
      reordered.forEach((page, idx) => {
        const current = nextExtensions[page.href] ?? {};
        const cleaned = cleanOverride({ ...current, order: (idx + 1) * 10 });
        if (cleaned) {
          nextExtensions[page.href] = cleaned;
        }
      });
      return { ...prev, extensions: nextExtensions };
    });
  }

  function toggleWorkspaceForPage(href: string, workspaceId: string) {
    const current = draft.extensions[href]?.workspaces ?? [];
    const next = current.includes(workspaceId)
      ? current.filter((id) => id !== workspaceId)
      : [...current, workspaceId];
    patchExtension(href, { workspaces: next });
  }

  function setCollectionIcon(collectionName: string, iconName: string) {
    setStatus(null);
    setError(null);
    setDraft((prev) => {
      const next = { ...prev.collectionIcons };
      if (!iconName) {
        delete next[collectionName];
      } else {
        next[collectionName] = iconName;
      }
      return { ...prev, collectionIcons: next };
    });
  }

  async function saveChanges() {
    setSaving(true);
    setError(null);
    setStatus(null);
    try {
      const response = await requestJson<{ data: NavigationSettings }>(
        "/api/settings/navigation",
        "PUT",
        draft,
      );
      const persisted = cloneSettings(response.data);
      setSaved(persisted);
      setDraft(persisted);
      applyGlobalSettings(persisted);
      setStatus(ru ? "Настройки навигации сохранены" : "Navigation saved");
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : ru
            ? "Не удалось сохранить настройки навигации"
            : "Failed to save navigation settings",
      );
    } finally {
      setSaving(false);
    }
  }

  function resetDraft() {
    setDraft(cloneSettings(saved));
    setError(null);
    setStatus(null);
  }

  return (
    <div className="space-y-8">
      {/* 1. Global Extension Placement Mode */}
      <section className="space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-foreground">
            {ru
              ? "Размещение расширений по умолчанию"
              : "Default extension placement"}
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {ru
              ? "Определяет, где отображаются приложения, если для них не задано отдельное правило ниже."
              : "Controls where extension pages appear unless overridden individually below."}
          </p>
        </div>
        <div
          role="radiogroup"
          aria-label={ru ? "Режим размещения расширений" : "Extension nav mode"}
          className="grid gap-3 sm:grid-cols-2"
        >
          {MODE_OPTIONS.map((option) => {
            const active = draft.extensionMode === option.id;
            const Icon = option.icon;
            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={readOnly || saving}
                onClick={() => {
                  setStatus(null);
                  setDraft((prev) => ({ ...prev, extensionMode: option.id }));
                }}
                className={cn(
                  "flex items-start gap-3 rounded-2xl border p-4 text-left transition-all",
                  active
                    ? "border-foreground/40 bg-accent/70 shadow-xs"
                    : "border-border bg-card hover:border-foreground/20 hover:bg-accent/35",
                  (readOnly || saving) && "cursor-not-allowed opacity-60",
                )}
              >
                <span
                  className={cn(
                    "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border",
                    active
                      ? "border-foreground/20 bg-primary text-primary-foreground"
                      : "border-border bg-muted text-muted-foreground",
                  )}
                >
                  <Icon
                    className="size-4"
                    aria-hidden="true"
                  />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                    {ru ? option.ruTitle : option.enTitle}
                    {active && <Check className="ml-auto size-4 shrink-0" />}
                  </span>
                  <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">
                    {ru ? option.ruDesc : option.enDesc}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 2. Collection & App Icon Style */}
      <section className="space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-foreground">
            {ru ? "Стиль иконок коллекций" : "Collection icon style"}
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {ru
              ? "Применяется в боковом меню, на главной странице и в быстром поиске ⌘K."
              : "Applies to the sidebar, home cards, and ⌘K command palette."}
          </p>
        </div>
        <div
          role="radiogroup"
          aria-label={ru ? "Стиль иконок" : "Icon style"}
          className="grid gap-3 sm:grid-cols-2"
        >
          {(
            [
              {
                id: "tinted" as CollectionIconStyle,
                ruTitle: "Soft Tint",
                enTitle: "Soft Tint",
                ruDesc:
                  "Нейтральный интерфейс с мягкими семантическими оттенками иконок.",
                enDesc:
                  "Neutral monochrome chrome with subtle semantic icon tints.",
              },
              {
                id: "mono" as CollectionIconStyle,
                ruTitle: "Pure Mono",
                enTitle: "Pure Mono",
                ruDesc: "Строгий монохром без цветных подложек у иконок.",
                enDesc: "Strict grayscale icons with zero color tinting.",
              },
            ] as const
          ).map((option) => {
            const active = draft.iconStyle === option.id;
            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={readOnly || saving}
                onClick={() => {
                  setStatus(null);
                  setDraft((prev) => ({ ...prev, iconStyle: option.id }));
                }}
                className={cn(
                  "flex items-center gap-3.5 rounded-2xl border p-4 text-left transition-all",
                  active
                    ? "border-foreground/40 bg-accent/70 shadow-xs"
                    : "border-border bg-card hover:border-foreground/20 hover:bg-accent/35",
                  (readOnly || saving) && "cursor-not-allowed opacity-60",
                )}
              >
                <span className="flex shrink-0 items-center gap-1.5">
                  <CollectionIconBadge
                    collection={{ name: "shops" }}
                    iconStyle={option.id}
                    size="sm"
                  />
                  <CollectionIconBadge
                    collection={{ name: "prompts" }}
                    iconStyle={option.id}
                    size="sm"
                  />
                  <CollectionIconBadge
                    collection={{ name: "clients" }}
                    iconStyle={option.id}
                    size="sm"
                  />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                    {ru ? option.ruTitle : option.enTitle}
                    {active && <Check className="ml-auto size-4 shrink-0" />}
                  </span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    {ru ? option.ruDesc : option.enDesc}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. Per-Extension Placement, Label, Icon, Order & Workspace Overrides */}
      <section className="space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-foreground">
            {ru
              ? "Индивидуальная настройка расширений"
              : "Per-extension overrides"}
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {ru
              ? "Можно закрепить нужное приложение в шапке, скрыть служебное из меню, переименовать или ограничить конкретными пространствами."
              : "Pin key apps to the header, hide utility pages from menus, customize labels/icons, or scope to workspaces."}
          </p>
        </div>

        {orderedPages.length === 0 ? (
          <p className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">
            {ru
              ? "Нет активных UI-страниц расширений."
              : "No active extension UI pages."}
          </p>
        ) : (
          <div className="space-y-3">
            {orderedPages.map((page, index) => {
              const override = draft.extensions[page.href] ?? {};
              const placement: ExtensionPagePlacement =
                override.placement ?? "default";
              const effectiveIcon = override.icon || page.icon;
              const selectedWorkspaces = override.workspaces ?? [];

              return (
                <div
                  key={page.href}
                  className="space-y-3 rounded-2xl border border-border bg-card p-4"
                >
                  <div className="flex flex-wrap items-center gap-3">
                    <AppIconBadge
                      icon={effectiveIcon}
                      namespace={page.namespace}
                      id={page.id}
                      iconStyle={draft.iconStyle}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-foreground">
                        {override.label?.trim() || page.title}
                      </div>
                      <div className="truncate font-mono text-xs text-muted-foreground">
                        {page.href}
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        disabled={readOnly || saving || index === 0}
                        aria-label={ru ? "Поднять выше" : "Move up"}
                        onClick={() => movePage(index, -1)}
                      >
                        <ArrowUp className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        disabled={
                          readOnly ||
                          saving ||
                          index === orderedPages.length - 1
                        }
                        aria-label={ru ? "Опустить ниже" : "Move down"}
                        onClick={() => movePage(index, 1)}
                      >
                        <ArrowDown className="size-3.5" />
                      </Button>
                    </div>
                  </div>

                  <div className="grid gap-3 md:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label
                        htmlFor={`ext-place-${page.href}`}
                        className="text-xs text-muted-foreground"
                      >
                        {ru ? "Расположение в меню" : "Menu placement"}
                      </Label>
                      <select
                        id={`ext-place-${page.href}`}
                        disabled={readOnly || saving}
                        value={placement}
                        onChange={(event) =>
                          patchExtension(page.href, {
                            placement: event.target
                              .value as ExtensionPagePlacement,
                          })
                        }
                        className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm text-foreground"
                      >
                        {PLACEMENT_OPTIONS.map((opt) => (
                          <option
                            key={opt.value}
                            value={opt.value}
                          >
                            {ru ? opt.ru : opt.en}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <Label
                        htmlFor={`ext-label-${page.href}`}
                        className="text-xs text-muted-foreground"
                      >
                        {ru ? "Название в меню" : "Display label"}
                      </Label>
                      <Input
                        id={`ext-label-${page.href}`}
                        disabled={readOnly || saving}
                        maxLength={120}
                        value={override.label ?? ""}
                        placeholder={page.title}
                        onChange={(event) =>
                          patchExtension(page.href, {
                            label: event.target.value,
                          })
                        }
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label
                        htmlFor={`ext-icon-${page.href}`}
                        className="text-xs text-muted-foreground"
                      >
                        {ru ? "Иконка" : "Icon"}
                      </Label>
                      <select
                        id={`ext-icon-${page.href}`}
                        disabled={readOnly || saving}
                        value={override.icon ?? ""}
                        onChange={(event) =>
                          patchExtension(page.href, {
                            icon: event.target.value || null,
                          })
                        }
                        className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm text-foreground"
                      >
                        <option value="">
                          {ru
                            ? `По умолчанию (${page.icon || "Puzzle"})`
                            : `Default (${page.icon || "Puzzle"})`}
                        </option>
                        {CURATED_ICON_NAMES.map((iconName) => (
                          <option
                            key={iconName}
                            value={iconName}
                          >
                            {iconName}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {workspaces.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <div className="text-xs text-muted-foreground">
                        {ru
                          ? "Рабочие пространства (если ничего не выбрано — видно везде)"
                          : "Workspaces (leave empty to show in all workspaces)"}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {workspaces.map((ws) => {
                          const checked = selectedWorkspaces.includes(ws.id);
                          return (
                            <button
                              key={ws.id}
                              type="button"
                              disabled={readOnly || saving}
                              aria-pressed={checked}
                              onClick={() =>
                                toggleWorkspaceForPage(page.href, ws.id)
                              }
                              className={cn(
                                "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs transition-colors",
                                checked
                                  ? "border-foreground/40 bg-primary text-primary-foreground"
                                  : "border-border bg-background text-muted-foreground hover:text-foreground",
                              )}
                            >
                              {checked && <Check className="size-3" />}
                              <span>{ws.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 4. Optional Per-Collection Icon Customization */}
      {collections.length > 0 && (
        <section className="rounded-2xl border border-border bg-card">
          <button
            type="button"
            onClick={() => setShowCollections((value) => !value)}
            aria-expanded={showCollections}
            className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left"
          >
            <div>
              <div className="text-sm font-semibold text-foreground">
                {ru ? "Иконки отдельных коллекций" : "Custom collection icons"}
              </div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                {ru
                  ? "Иконки подбираются автоматически по семантике названия. Здесь можно задать свою для любой таблицы."
                  : "Icons are inferred automatically from collection names; override any table here."}
              </div>
            </div>
            <ChevronDown
              className={cn(
                "size-4 shrink-0 text-muted-foreground transition-transform",
                showCollections && "rotate-180",
              )}
              aria-hidden="true"
            />
          </button>
          {showCollections && (
            <div className="grid gap-2.5 border-t border-border p-4 sm:grid-cols-2 lg:grid-cols-3">
              {collections.map((collection) => {
                const customIcon = draft.collectionIcons[collection.name] ?? "";
                const resolved = resolveCollectionVisual(
                  collection,
                  draft.collectionIcons,
                );
                return (
                  <div
                    key={collection.name}
                    className="flex items-center gap-2.5 rounded-xl border border-border/80 bg-background/60 p-2.5"
                  >
                    <CollectionIconBadge
                      collection={collection}
                      customIcons={draft.collectionIcons}
                      iconStyle={draft.iconStyle}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-medium text-foreground">
                        {collection.displayName || collection.name}
                      </div>
                      <select
                        disabled={readOnly || saving}
                        aria-label={collection.displayName || collection.name}
                        value={customIcon}
                        onChange={(event) =>
                          setCollectionIcon(collection.name, event.target.value)
                        }
                        className="mt-1 h-7 w-full rounded-md border border-input bg-background px-2 text-xs text-foreground"
                      >
                        <option value="">
                          {ru
                            ? `Авто (${resolved.iconName})`
                            : `Auto (${resolved.iconName})`}
                        </option>
                        {CURATED_ICON_NAMES.map((iconName) => (
                          <option
                            key={iconName}
                            value={iconName}
                          >
                            {iconName}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Save Action Footer */}
      {!readOnly && (
        <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
          <Button
            type="button"
            disabled={!dirty || saving}
            onClick={() => void saveChanges()}
            className="rounded-full"
          >
            <Save className="size-4" />
            {saving
              ? ru
                ? "Сохранение…"
                : "Saving…"
              : ru
                ? "Сохранить навигацию"
                : "Save navigation"}
          </Button>
          {dirty && (
            <Button
              type="button"
              variant="ghost"
              disabled={saving}
              onClick={resetDraft}
              className="rounded-full"
            >
              <RotateCcw className="size-4" />
              {ru ? "Отменить изменения" : "Reset"}
            </Button>
          )}
          {status && (
            <p
              role="status"
              className="text-xs text-status-ok-fg"
            >
              {status}
            </p>
          )}
          {error && (
            <p
              role="alert"
              className="text-xs text-destructive"
            >
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
