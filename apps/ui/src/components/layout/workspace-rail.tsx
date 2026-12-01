"use client";

import { useState } from "react";
import { Layers3, Plus, Search, Settings2 } from "lucide-react";
import type { SettingsSection } from "@asmblyr-collaborative/contracts";
import { useTranslations } from "@asmblyr-collaborative/kit/ui/i18n";
import { WorkspaceLink as Link } from "@/components/workspaces/workspace-link";
import { useWorkspace } from "@/components/workspaces/workspace-provider";
import { WorkspaceEditor } from "@/components/workspaces/workspace-editor";
import { UserMenu } from "@/components/auth/user-menu";
import { settingsPages } from "@/components/admin/settings/sections";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useSidebar } from "@/components/ui/sidebar";
import { DynamicLucideIcon } from "./lucide-icon";
import {
  matchesWorkspace,
  workspaceAccent,
  workspaceMonogram,
} from "@/lib/workspace-accent";
import {
  aggregateWorkspaceBadge,
  badgeDotClasses,
} from "@/components/plugins/use-plugin-badges";
import type {
  PluginPageBadgeResponse,
  ResolvedPluginPage,
} from "@/components/plugins/plugin-nav-types";
import type { SessionUser } from "@/lib/session";
import type { Workspace } from "@/lib/workspaces";
import { useUiCopy } from "@/lib/ui-copy";
import { cn } from "@/lib/utils";

interface WorkspaceRailProps {
  collections: readonly { name: string; displayName?: string | null }[];
  pluginPages: readonly ResolvedPluginPage[];
  badges: Record<string, PluginPageBadgeResponse>;
  user: SessionUser | null;
  settingsSections: SettingsSection[];
  pathname: string;
  onOpenCommandPalette: () => void;
}

export function WorkspaceRail({
  collections,
  pluginPages,
  badges,
  user,
  settingsSections,
  pathname,
  onOpenCommandPalette,
}: WorkspaceRailProps) {
  const copy = useUiCopy();
  const { t, locale } = useTranslations();
  const state = useWorkspace();
  const { open, setOpen } = useSidebar();
  const [editor, setEditor] = useState<{ workspace: Workspace | null } | null>(
    null,
  );

  if (!state) {
    return null;
  }

  const superuser = Boolean(user?.superuser);
  const hasSettings = settingsPages(settingsSections, superuser).length > 0;
  const allActive = !state.active;
  const isSettingsPath = pathname.startsWith("/admin/settings");

  const allBadge = aggregateWorkspaceBadge(Object.values(badges));

  function handleSelect(id: string | null) {
    const isCurrent = (state?.active?.id ?? null) === id;
    if (isCurrent) {
      setOpen(!open);
      return;
    }
    if (!open) {
      setOpen(true);
    }
    void state?.select(id);
  }

  return (
    <>
      <nav
        data-slot="workspace-rail"
        aria-label={copy("Рабочие пространства")}
        className="sticky top-0 z-20 hidden h-dvh w-14 shrink-0 flex-col items-center border-r border-sidebar-border bg-sidebar py-2.5 text-sidebar-foreground md:flex"
      >
        {/* All Workspaces tile */}
        <div className="relative flex w-full items-center justify-center">
          <span
            aria-hidden="true"
            className={cn(
              "absolute left-0 h-5 w-[3px] rounded-r-full bg-primary transition-all duration-150",
              allActive ? "opacity-100 scale-y-100" : "opacity-0 scale-y-50",
            )}
          />
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                disabled={state.pending}
                aria-label={copy("Все коллекции")}
                aria-pressed={allActive}
                onClick={() => handleSelect(null)}
                className={cn(
                  "relative flex size-9 items-center justify-center rounded-xl transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring",
                  allActive
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "bg-sidebar-accent/50 text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground",
                )}
              >
                <Layers3
                  className="size-4"
                  aria-hidden="true"
                />
                {!allActive && allBadge && (
                  <span
                    aria-hidden="true"
                    className={cn(
                      "absolute -top-0.5 -right-0.5 size-2.5 rounded-full ring-2 ring-sidebar",
                      badgeDotClasses(allBadge.tone),
                    )}
                  />
                )}
              </button>
            </TooltipTrigger>
            <TooltipContent
              side="right"
              sideOffset={10}
              className="space-y-0.5"
            >
              <p className="font-medium">
                {locale === "ru" ? "Все пространства" : "All workspaces"}
              </p>
              <p className="text-[11px] opacity-80">
                {collections.length} {locale === "ru" ? "колл." : "collections"}
                {pluginPages.length > 0
                  ? ` · ${pluginPages.length} ${locale === "ru" ? "прил." : "apps"}`
                  : ""}
              </p>
            </TooltipContent>
          </Tooltip>
        </div>

        <div
          aria-hidden="true"
          className="my-2.5 h-px w-6 bg-sidebar-border"
        />

        {/* Workspace / Domain tiles */}
        <div className="no-scrollbar flex min-h-0 w-full flex-1 flex-col items-center gap-2 overflow-y-auto py-0.5">
          {state.workspaces.map((workspace) => {
            const active = state.active?.id === workspace.id;
            const accent = workspaceAccent(workspace);
            const monogram = workspaceMonogram(workspace.name);
            const workspaceApps = pluginPages.filter((page) =>
              matchesWorkspace(page.workspace, workspace),
            );
            const wsBadge = aggregateWorkspaceBadge(
              workspaceApps.map((page) => badges[page.href]),
            );

            return (
              <div
                key={workspace.id}
                className="relative flex w-full items-center justify-center"
              >
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: accent.solid }}
                  className={cn(
                    "absolute left-0 h-5 w-[3px] rounded-r-full transition-all duration-150",
                    active ? "opacity-100 scale-y-100" : "opacity-0 scale-y-50",
                  )}
                />
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      disabled={state.pending}
                      aria-label={workspace.name}
                      aria-pressed={active}
                      onClick={() => handleSelect(workspace.id)}
                      style={{
                        backgroundColor: active
                          ? accent.activeTileBg
                          : accent.tileBg,
                        color: accent.fg,
                        boxShadow: active
                          ? `inset 0 0 0 1.5px ${accent.ring}`
                          : undefined,
                      }}
                      className={cn(
                        "relative flex size-9 items-center justify-center rounded-xl text-xs font-semibold tracking-tight transition-all duration-150 hover:scale-[1.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring",
                        active && "shadow-xs",
                      )}
                    >
                      {workspace.icon ? (
                        <DynamicLucideIcon
                          name={workspace.icon}
                          className="size-4"
                          aria-hidden="true"
                        />
                      ) : (
                        <span aria-hidden="true">{monogram}</span>
                      )}
                      {wsBadge && (
                        <span
                          aria-hidden="true"
                          className={cn(
                            "absolute -top-1 -right-1 flex min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-semibold leading-4 text-white ring-2 ring-sidebar tabular-nums",
                            badgeDotClasses(wsBadge.tone),
                          )}
                        >
                          {wsBadge.count !== undefined
                            ? wsBadge.count > 99
                              ? "99+"
                              : wsBadge.count
                            : ""}
                        </span>
                      )}
                    </button>
                  </TooltipTrigger>
                  <TooltipContent
                    side="right"
                    sideOffset={10}
                    className="max-w-56 space-y-0.5"
                  >
                    <p className="font-medium">{workspace.name}</p>
                    {workspace.description && (
                      <p className="line-clamp-2 text-[11px] opacity-80">
                        {workspace.description}
                      </p>
                    )}
                    <p className="text-[11px] opacity-75">
                      {workspace.collections.length}{" "}
                      {locale === "ru" ? "колл." : "collections"}
                      {workspaceApps.length > 0
                        ? ` · ${workspaceApps.length} ${locale === "ru" ? "прил." : "apps"}`
                        : ""}
                    </p>
                  </TooltipContent>
                </Tooltip>
              </div>
            );
          })}

          {superuser && (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  aria-label={copy("Новый workspace")}
                  onClick={() => setEditor({ workspace: null })}
                  className="flex size-9 items-center justify-center rounded-xl border border-dashed border-sidebar-border text-muted-foreground transition-colors hover:border-foreground/30 hover:bg-sidebar-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
                >
                  <Plus
                    className="size-4"
                    aria-hidden="true"
                  />
                </button>
              </TooltipTrigger>
              <TooltipContent
                side="right"
                sideOffset={10}
              >
                {copy("Новый workspace")}
              </TooltipContent>
            </Tooltip>
          )}
        </div>

        {/* Footer anchors: Quick Search, Admin Settings, User */}
        <div className="mt-2 flex w-full flex-col items-center gap-1.5 border-t border-sidebar-border pt-2.5">
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label={copy("Глобальный поиск")}
                onClick={onOpenCommandPalette}
                className="flex size-9 items-center justify-center rounded-xl text-sidebar-foreground/75 transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
              >
                <Search
                  className="size-4"
                  aria-hidden="true"
                />
              </button>
            </TooltipTrigger>
            <TooltipContent
              side="right"
              sideOffset={10}
            >
              {copy("Глобальный поиск")} (⌘K)
            </TooltipContent>
          </Tooltip>

          {hasSettings && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Link
                  href="/admin/settings"
                  aria-label={t("nav.admin")}
                  aria-current={isSettingsPath ? "page" : undefined}
                  className={cn(
                    "flex size-9 items-center justify-center rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring",
                    isSettingsPath
                      ? "bg-sidebar-accent text-primary"
                      : "text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-foreground",
                  )}
                >
                  <Settings2
                    className="size-4"
                    aria-hidden="true"
                  />
                </Link>
              </TooltipTrigger>
              <TooltipContent
                side="right"
                sideOffset={10}
              >
                {t("nav.admin")}
              </TooltipContent>
            </Tooltip>
          )}

          <UserMenu
            user={user}
            compact
          />
        </div>
      </nav>

      {editor && (
        <WorkspaceEditor
          key={editor.workspace?.id || "new"}
          workspace={editor.workspace}
          collections={[...collections]}
          onClose={() => setEditor(null)}
          onChanged={state.reload}
        />
      )}
    </>
  );
}

/** Compact horizontal workspace pill rail rendered inside the mobile sidebar drawer. */
export function MobileWorkspaceStrip({
  collections,
  superuser,
  onSelectComplete,
}: {
  collections: readonly { name: string; displayName?: string | null }[];
  superuser: boolean;
  onSelectComplete?: () => void;
}) {
  const copy = useUiCopy();
  const { locale } = useTranslations();
  const state = useWorkspace();
  const [editor, setEditor] = useState<{ workspace: Workspace | null } | null>(
    null,
  );
  if (!state) return null;

  function choose(id: string | null) {
    void state?.select(id);
    onSelectComplete?.();
  }

  return (
    <div className="border-b border-sidebar-border px-2 pb-2 md:hidden">
      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto py-1">
        <button
          type="button"
          disabled={state.pending}
          onClick={() => choose(null)}
          className={cn(
            "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors",
            !state.active
              ? "bg-primary text-primary-foreground"
              : "bg-sidebar-accent/50 text-sidebar-foreground/80 hover:bg-sidebar-accent",
          )}
        >
          <Layers3
            className="size-3.5"
            aria-hidden="true"
          />
          <span>{locale === "ru" ? "Все" : "All"}</span>
        </button>

        {state.workspaces.map((workspace) => {
          const active = state.active?.id === workspace.id;
          const accent = workspaceAccent(workspace);
          return (
            <button
              key={workspace.id}
              type="button"
              disabled={state.pending}
              onClick={() => choose(workspace.id)}
              style={
                active
                  ? {
                      backgroundColor: accent.activeTileBg,
                      color: accent.fg,
                      boxShadow: `inset 0 0 0 1px ${accent.ring}`,
                    }
                  : undefined
              }
              className={cn(
                "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors",
                !active &&
                  "bg-sidebar-accent/40 text-sidebar-foreground/80 hover:bg-sidebar-accent",
              )}
            >
              <span
                aria-hidden="true"
                style={{ backgroundColor: accent.solid }}
                className="size-2 shrink-0 rounded-full"
              />
              <span className="max-w-28 truncate">{workspace.name}</span>
            </button>
          );
        })}

        {superuser && (
          <button
            type="button"
            aria-label={copy("Новый workspace")}
            onClick={() => setEditor({ workspace: null })}
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-dashed border-sidebar-border text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
          >
            <Plus
              className="size-3.5"
              aria-hidden="true"
            />
          </button>
        )}
      </div>
      {editor && (
        <WorkspaceEditor
          key={editor.workspace?.id || "new"}
          workspace={editor.workspace}
          collections={[...collections]}
          onClose={() => setEditor(null)}
          onChanged={state.reload}
        />
      )}
    </div>
  );
}
