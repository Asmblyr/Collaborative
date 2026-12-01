"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import {
  ArrowRight,
  Database,
  Files,
  Home,
  Layers3,
  Moon,
  Search,
  Settings,
  Settings2,
  Sun,
  X,
} from "lucide-react";
import type { SettingsSection } from "@asmblyr-collaborative/contracts";
import { useTranslations } from "@asmblyr-collaborative/kit/ui/i18n";
import { useWorkspace } from "@/components/workspaces/workspace-provider";
import { useOptionalAccountTheme } from "@/components/settings/account-theme";
import {
  settingsHref,
  settingsPages,
} from "@/components/admin/settings/sections";
import { AppIconBadge, CollectionIconBadge } from "./lucide-icon";
import { useNavigationSettings } from "./navigation-settings-provider";
import { badgeToneClasses } from "@/components/plugins/use-plugin-badges";
import type {
  PluginPageBadgeResponse,
  ResolvedPluginPage,
} from "@/components/plugins/plugin-nav-types";
import type { NavCollection } from "./admin-navigation";
import type { CollectionFolder } from "@/components/items/types";
import type { SessionUser } from "@/lib/session";
import { collectionHref } from "@/lib/item-location";
import { itemSearchHref, type SearchResults } from "@/lib/search";
import { requestJson } from "@/lib/http-request";
import { workspaceAccent } from "@/lib/workspace-accent";
import {
  filterPaletteItems,
  type PaletteSearchable,
} from "@/lib/command-palette-search";
import { useUiCopy } from "@/lib/ui-copy";
import { cn } from "@/lib/utils";

interface CommandEntry extends PaletteSearchable {
  readonly group: "apps" | "collections" | "workspaces" | "records" | "actions";
  readonly badgeText?: string;
  readonly badgeTone?: PluginPageBadgeResponse["tone"];
  readonly metaLabel?: string;
  readonly accentColor?: string;
  readonly iconName?: string;
  readonly collectionIcon?: NavCollection;
  readonly actionIcon?:
    | "home"
    | "collections"
    | "files"
    | "admin"
    | "settings"
    | "theme"
    | "workspace-all"
    | "search";
  readonly onSelect: () => void;
}

export function CommandPalette({
  open,
  onOpenChange,
  collections,
  folders,
  pluginPages,
  badges = {},
  user,
  settingsSections,
}: {
  open: boolean;
  onOpenChange: (next: boolean) => void;
  collections: readonly NavCollection[];
  folders: readonly CollectionFolder[];
  pluginPages: readonly ResolvedPluginPage[];
  badges?: Record<string, PluginPageBadgeResponse>;
  user: SessionUser | null;
  settingsSections: SettingsSection[];
}) {
  const copy = useUiCopy();
  const { t, locale } = useTranslations();
  const router = useRouter();
  const workspace = useWorkspace();
  const { settings: navSettings } = useNavigationSettings();
  const { resolvedTheme, setTheme } = useTheme();
  const accountTheme = useOptionalAccountTheme();

  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [remoteState, setRemoteState] = useState<{
    query: string;
    results: SearchResults | null;
  }>({ query: "", results: null });

  const trimmedQuery = query.trim();
  const remoteResults =
    trimmedQuery.length >= 2 && remoteState.query === trimmedQuery
      ? remoteState.results
      : null;
  const searchingRemote =
    open && trimmedQuery.length >= 2 && remoteState.query !== trimmedQuery;

  const closeAndReset = useCallback(() => {
    onOpenChange(false);
    setQuery("");
    setActiveIndex(0);
    setRemoteState({ query: "", results: null });
  }, [onOpenChange]);

  const navigateTo = useCallback(
    (href: string) => {
      closeAndReset();
      router.push(workspace?.href(href) ?? href);
    },
    [closeAndReset, router, workspace],
  );

  // Global ⌘K / Ctrl+K shortcut.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (
        event.key.toLowerCase() !== "k" ||
        !(event.metaKey || event.ctrlKey) ||
        event.altKey ||
        event.shiftKey
      ) {
        return;
      }
      const openNativeDialog = document.querySelector("dialog[open]");
      if (openNativeDialog) {
        return;
      }
      event.preventDefault();
      onOpenChange(!open);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  // Auto-focus input whenever opened.
  useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  // Debounced server record search for queries of 2+ characters.
  useEffect(() => {
    if (!open || trimmedQuery.length < 2) {
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const result = await requestJson<SearchResults>(
          `/api/search?q=${encodeURIComponent(trimmedQuery)}`,
          "GET",
          undefined,
          controller.signal,
        );
        if (!controller.signal.aborted) {
          setRemoteState({ query: trimmedQuery, results: result });
        }
      } catch {
        if (!controller.signal.aborted) {
          setRemoteState({ query: trimmedQuery, results: null });
        }
      }
    }, 220);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, trimmedQuery]);

  const folderNames = useMemo(
    () => new Map(folders.map((folder) => [folder.id, folder.name])),
    [folders],
  );

  const collectionTitleMap = useMemo(
    () =>
      new Map(
        collections.map((entry) => [
          entry.name,
          entry.displayName || entry.name,
        ]),
      ),
    [collections],
  );

  const appEntries = useMemo<CommandEntry[]>(() => {
    const all: CommandEntry[] = pluginPages.map((page) => {
      const badge = badges[page.href];
      const badgeText =
        badge?.label ??
        (badge?.count !== undefined && badge.count > 0
          ? badge.count > 99
            ? "99+"
            : String(badge.count)
          : undefined);
      return {
        id: `app:${page.href}`,
        group: "apps",
        title: page.title,
        subtitle: page.description,
        metaLabel: page.group || page.workspace || page.namespace,
        iconName: page.icon,
        badgeText,
        badgeTone: badge?.tone,
        keywords: [
          page.namespace,
          page.id,
          page.group,
          page.workspace,
          page.description,
          "app",
          "extension",
          "plugin",
          "приложение",
          "расширение",
        ],
        onSelect: () => navigateTo(page.href),
      };
    });
    return filterPaletteItems(all, trimmedQuery, trimmedQuery ? 8 : 6);
  }, [pluginPages, badges, trimmedQuery, navigateTo]);

  const collectionEntries = useMemo<CommandEntry[]>(() => {
    const visible = collections.filter((entry) => !entry.hidden);
    const all: CommandEntry[] = visible.map((collection) => {
      const folder = collection.folderId
        ? folderNames.get(collection.folderId)
        : undefined;
      return {
        id: `collection:${collection.name}`,
        group: "collections",
        title: collection.displayName || collection.name,
        subtitle:
          collection.displayName && collection.displayName !== collection.name
            ? collection.name
            : undefined,
        metaLabel: folder,
        collectionIcon: collection,
        keywords: [collection.name, folder, "table", "collection", "таблица"],
        onSelect: () => navigateTo(collectionHref(collection.name)),
      };
    });
    return filterPaletteItems(all, trimmedQuery, trimmedQuery ? 8 : 6);
  }, [collections, folderNames, trimmedQuery, navigateTo]);

  const workspaceEntries = useMemo<CommandEntry[]>(() => {
    if (!workspace || workspace.workspaces.length === 0) {
      return [];
    }
    const all: CommandEntry[] = [
      {
        id: "workspace:all",
        group: "workspaces",
        title: locale === "ru" ? "Все пространства" : "All workspaces",
        subtitle: copy("Все коллекции"),
        actionIcon: "workspace-all",
        keywords: ["all", "workspace", "все", "пространства"],
        onSelect: () => {
          closeAndReset();
          void workspace.select(null);
        },
      },
      ...workspace.workspaces.map((entry) => {
        const accent = workspaceAccent(entry);
        return {
          id: `workspace:${entry.id}`,
          group: "workspaces" as const,
          title: entry.name,
          subtitle: entry.description || undefined,
          accentColor: accent.solid,
          metaLabel:
            workspace.active?.id === entry.id
              ? locale === "ru"
                ? "Активно"
                : "Active"
              : undefined,
          keywords: [
            entry.slug,
            entry.description,
            "workspace",
            "пространство",
          ],
          onSelect: () => {
            closeAndReset();
            void workspace.select(entry.id);
          },
        };
      }),
    ];
    return filterPaletteItems(all, trimmedQuery, trimmedQuery ? 5 : 4);
  }, [workspace, locale, copy, trimmedQuery, closeAndReset]);

  const actionEntries = useMemo<CommandEntry[]>(() => {
    const superuser = Boolean(user?.superuser);
    const nextTheme = resolvedTheme === "dark" ? "light" : "dark";
    const list: CommandEntry[] = [
      {
        id: "action:home",
        group: "actions",
        title: t("nav.home"),
        actionIcon: "home",
        keywords: ["home", "launchpad", "главная"],
        onSelect: () => navigateTo("/"),
      },
      {
        id: "action:toggle-theme",
        group: "actions",
        title:
          nextTheme === "dark"
            ? locale === "ru"
              ? "Переключить на тёмную тему"
              : "Switch to dark theme"
            : locale === "ru"
              ? "Переключить на светлую тему"
              : "Switch to light theme",
        actionIcon: "theme",
        keywords: ["theme", "dark", "light", "appearance", "тема"],
        onSelect: () => {
          closeAndReset();
          if (accountTheme) {
            accountTheme.saveTheme(nextTheme);
          } else {
            setTheme(nextTheme);
          }
        },
      },
      {
        id: "action:account",
        group: "actions",
        title: t("nav.account"),
        actionIcon: "settings",
        keywords: ["profile", "account", "settings", "профиль", "настройки"],
        onSelect: () => navigateTo("/settings"),
      },
    ];

    if (superuser) {
      list.push({
        id: "action:manage-collections",
        group: "actions",
        title: t("nav.collections"),
        actionIcon: "collections",
        keywords: ["schema", "collections", "tables", "коллекции", "схема"],
        onSelect: () => navigateTo("/admin/collections"),
      });
    }

    if (superuser || settingsSections.includes("files")) {
      list.push({
        id: "action:files",
        group: "actions",
        title: t("nav.files"),
        actionIcon: "files",
        keywords: ["files", "media", "файлы"],
        onSelect: () => navigateTo("/files"),
      });
    }

    const adminPages = settingsPages(settingsSections, superuser);
    if (adminPages.length > 0) {
      list.push({
        id: "action:admin",
        group: "actions",
        title: t("nav.admin"),
        actionIcon: "admin",
        keywords: ["admin", "settings", "system", "администрирование"],
        onSelect: () => navigateTo("/admin/settings"),
      });
      for (const section of adminPages) {
        const label = t(`admin.${section.id}`, copy(section.title));
        list.push({
          id: `action:admin:${section.id}`,
          group: "actions",
          title: `${t("admin.title")} / ${label}`,
          actionIcon: "admin",
          keywords: [section.id, section.title, section.group, "settings"],
          onSelect: () => navigateTo(settingsHref(section.id)),
        });
      }
    }

    if (trimmedQuery) {
      list.push({
        id: "action:full-search",
        group: "actions",
        title: `${copy("Открыть страницу поиска")}: “${trimmedQuery}”`,
        actionIcon: "search",
        keywords: [trimmedQuery],
        onSelect: () =>
          navigateTo(`/search?q=${encodeURIComponent(trimmedQuery)}`),
      });
    }

    return filterPaletteItems(list, trimmedQuery, trimmedQuery ? 6 : 4);
  }, [
    user?.superuser,
    resolvedTheme,
    t,
    locale,
    settingsSections,
    trimmedQuery,
    copy,
    navigateTo,
    closeAndReset,
    accountTheme,
    setTheme,
  ]);

  const recordEntries = useMemo<CommandEntry[]>(() => {
    if (!remoteResults?.items.length) {
      return [];
    }
    return remoteResults.items.slice(0, 5).map((item) => ({
      id: `record:${item.collection}:${item.id}`,
      group: "records",
      title: item.label,
      metaLabel: collectionTitleMap.get(item.collection) ?? item.collection,
      onSelect: () => navigateTo(itemSearchHref(item.collection, item.id)),
    }));
  }, [remoteResults, collectionTitleMap, navigateTo]);

  const sections = useMemo(() => {
    const result: {
      key: CommandEntry["group"];
      label: string;
      items: CommandEntry[];
    }[] = [];
    if (appEntries.length > 0) {
      result.push({ key: "apps", label: t("nav.apps"), items: appEntries });
    }
    if (collectionEntries.length > 0) {
      result.push({
        key: "collections",
        label: copy("Коллекции"),
        items: collectionEntries,
      });
    }
    if (recordEntries.length > 0) {
      result.push({
        key: "records",
        label: copy("Записи"),
        items: recordEntries,
      });
    }
    if (workspaceEntries.length > 0) {
      result.push({
        key: "workspaces",
        label: copy("Рабочие пространства"),
        items: workspaceEntries,
      });
    }
    if (actionEntries.length > 0) {
      result.push({
        key: "actions",
        label: locale === "ru" ? "Быстрые действия" : "Quick actions",
        items: actionEntries,
      });
    }
    return result;
  }, [
    appEntries,
    collectionEntries,
    recordEntries,
    workspaceEntries,
    actionEntries,
    t,
    copy,
    locale,
  ]);

  const flatItems = useMemo(
    () => sections.flatMap((section) => section.items),
    [sections],
  );
  const clampedActiveIndex =
    flatItems.length === 0 ? 0 : Math.min(activeIndex, flatItems.length - 1);

  useEffect(() => {
    if (!open) return;
    const activeNode = listRef.current?.querySelector<HTMLElement>(
      `[data-palette-index="${clampedActiveIndex}"]`,
    );
    activeNode?.scrollIntoView({ block: "nearest" });
  }, [open, clampedActiveIndex]);

  function handleKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeAndReset();
      return;
    }
    if (flatItems.length === 0) {
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((current) =>
        current + 1 < flatItems.length ? current + 1 : 0,
      );
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((current) =>
        current - 1 >= 0 ? current - 1 : flatItems.length - 1,
      );
    } else if (event.key === "Enter") {
      event.preventDefault();
      flatItems[clampedActiveIndex]?.onSelect();
    }
  }

  if (!open) {
    return null;
  }

  function renderIcon(entry: CommandEntry) {
    if (entry.group === "apps") {
      return (
        <AppIconBadge
          icon={entry.iconName}
          id={entry.id}
          iconStyle={navSettings.iconStyle}
          size="sm"
        />
      );
    }
    if (entry.group === "collections" && entry.collectionIcon) {
      return (
        <CollectionIconBadge
          collection={entry.collectionIcon}
          customIcons={navSettings.collectionIcons}
          iconStyle={navSettings.iconStyle}
          size="sm"
        />
      );
    }
    if (entry.group === "workspaces") {
      if (entry.accentColor) {
        return (
          <span
            aria-hidden="true"
            style={{ backgroundColor: entry.accentColor }}
            className="size-2.5 shrink-0 rounded-full"
          />
        );
      }
      return (
        <Layers3
          aria-hidden="true"
          className="size-4 shrink-0 text-muted-foreground"
        />
      );
    }
    if (entry.group === "records") {
      return (
        <ArrowRight
          aria-hidden="true"
          className="size-4 shrink-0 text-muted-foreground"
        />
      );
    }
    switch (entry.actionIcon) {
      case "home":
        return (
          <Home
            aria-hidden="true"
            className="size-4 shrink-0 text-muted-foreground"
          />
        );
      case "collections":
        return (
          <Database
            aria-hidden="true"
            className="size-4 shrink-0 text-muted-foreground"
          />
        );
      case "files":
        return (
          <Files
            aria-hidden="true"
            className="size-4 shrink-0 text-muted-foreground"
          />
        );
      case "admin":
        return (
          <Settings2
            aria-hidden="true"
            className="size-4 shrink-0 text-muted-foreground"
          />
        );
      case "settings":
        return (
          <Settings
            aria-hidden="true"
            className="size-4 shrink-0 text-muted-foreground"
          />
        );
      case "search":
        return (
          <Search
            aria-hidden="true"
            className="size-4 shrink-0 text-primary"
          />
        );
      case "theme":
        return resolvedTheme === "dark" ? (
          <Sun
            aria-hidden="true"
            className="size-4 shrink-0 text-muted-foreground"
          />
        ) : (
          <Moon
            aria-hidden="true"
            className="size-4 shrink-0 text-muted-foreground"
          />
        );
      default:
        return (
          <ArrowRight
            aria-hidden="true"
            className="size-4 shrink-0 text-muted-foreground"
          />
        );
    }
  }

  let runningIndex = 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={copy("Глобальный поиск")}
      onKeyDown={handleKeyDown}
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 px-4 pt-[12vh] backdrop-blur-[2px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          closeAndReset();
        }
      }}
    >
      <div className="flex max-h-[72vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border bg-popover text-popover-foreground shadow-2xl">
        {/* Search header */}
        <div className="flex items-center gap-2.5 border-b px-3.5 py-2.5">
          <Search
            aria-hidden="true"
            className="size-4 shrink-0 text-muted-foreground"
          />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls="command-palette-listbox"
            aria-activedescendant={
              flatItems[clampedActiveIndex]
                ? `palette-opt-${clampedActiveIndex}`
                : undefined
            }
            aria-label={copy("Глобальный поиск")}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            placeholder={
              locale === "ru"
                ? "Перейти к приложению, таблице, пространству или действию…"
                : "Jump to an app, collection, workspace, or action…"
            }
            maxLength={100}
            autoComplete="off"
            className="h-8 min-w-0 flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
          {query && (
            <button
              type="button"
              aria-label={locale === "ru" ? "Очистить" : "Clear"}
              onClick={() => {
                setQuery("");
                setActiveIndex(0);
                inputRef.current?.focus();
              }}
              className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X
                className="size-3.5"
                aria-hidden="true"
              />
            </button>
          )}
          <kbd className="hidden rounded border bg-muted/70 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline-block">
            Esc
          </kbd>
        </div>

        {/* Results listbox */}
        <div
          ref={listRef}
          id="command-palette-listbox"
          role="listbox"
          className="min-h-0 flex-1 overflow-y-auto p-2"
        >
          {sections.length === 0 ? (
            <p className="px-3 py-8 text-center text-sm text-muted-foreground">
              {searchingRemote ? copy("Ищем…") : copy("Ничего не найдено")}
            </p>
          ) : (
            sections.map((section) => (
              <div
                key={section.key}
                className="mb-2 last:mb-0"
              >
                <p className="px-2.5 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  {section.label}
                </p>
                <div className="space-y-0.5">
                  {section.items.map((entry) => {
                    const index = runningIndex;
                    runningIndex += 1;
                    const selected = index === clampedActiveIndex;
                    return (
                      <button
                        key={entry.id}
                        id={`palette-opt-${index}`}
                        data-palette-index={index}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        onMouseEnter={() => setActiveIndex(index)}
                        onClick={entry.onSelect}
                        className={cn(
                          "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors",
                          selected
                            ? "bg-accent text-accent-foreground"
                            : "text-foreground hover:bg-muted/70",
                        )}
                      >
                        {renderIcon(entry)}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">
                            {entry.title}
                          </span>
                          {entry.subtitle && (
                            <span className="block truncate text-xs text-muted-foreground">
                              {entry.subtitle}
                            </span>
                          )}
                        </span>
                        {entry.badgeText && (
                          <span
                            className={cn(
                              "inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full border px-1.5 text-[11px] font-medium leading-none tabular-nums",
                              badgeToneClasses(entry.badgeTone),
                            )}
                          >
                            {entry.badgeText}
                          </span>
                        )}
                        {entry.metaLabel && (
                          <span className="max-w-28 shrink-0 truncate rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                            {entry.metaLabel}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
          {searchingRemote && sections.length > 0 && (
            <p className="px-2.5 py-1.5 text-xs text-muted-foreground">
              {copy("Ищем…")}
            </p>
          )}
        </div>

        {/* Footer hints */}
        <div className="hidden items-center justify-between border-t bg-muted/30 px-3.5 py-1.5 text-[11px] text-muted-foreground sm:flex">
          <div className="flex items-center gap-3">
            <span>↑↓ {locale === "ru" ? "выбор" : "navigate"}</span>
            <span>↵ {locale === "ru" ? "открыть" : "open"}</span>
            <span>Esc {locale === "ru" ? "закрыть" : "close"}</span>
          </div>
          <span className="tabular-nums">
            {pluginPages.length} {locale === "ru" ? "прил." : "apps"} ·{" "}
            {collections.filter((c) => !c.hidden).length}{" "}
            {locale === "ru" ? "табл." : "collections"}
          </span>
        </div>
      </div>
    </div>
  );
}
