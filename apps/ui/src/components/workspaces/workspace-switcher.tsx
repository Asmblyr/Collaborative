"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronsUpDown,
  Layers3,
  Plus,
  Settings2,
  SlidersHorizontal,
} from "lucide-react";
import type { CollectionIconStyle } from "@asmblyr-collaborative/contracts";
import { useTranslations } from "@asmblyr-collaborative/kit/ui/i18n";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  AppIconBadge,
  DynamicLucideIcon,
} from "@/components/layout/lucide-icon";
import { badgeToneClasses } from "@/components/plugins/use-plugin-badges";
import type { PluginPageBadgeResponse } from "@/components/plugins/plugin-nav-types";
import type { ConfiguredPluginPage } from "@/components/plugins/plugin-nav-model";
import { workspaceAccent, workspaceMonogram } from "@/lib/workspace-accent";
import type { Workspace } from "@/lib/workspaces";
import { useWorkspace } from "./workspace-provider";
import { WorkspaceEditor } from "./workspace-editor";
import { useUiCopy } from "@/lib/ui-copy";
import { cn } from "@/lib/utils";

function formatBadge(badge?: PluginPageBadgeResponse): string | null {
  if (!badge) return null;
  if (badge.label) return badge.label;
  if (badge.count !== undefined && badge.count > 0) {
    return badge.count > 99 ? "99+" : String(badge.count);
  }
  return null;
}

export function WorkspaceSwitcher({
  collections,
  superuser,
  switcherApps = [],
  activeApp = null,
  badges = {},
  iconStyle = "tinted",
  canConfigureNavigation = false,
}: {
  collections: { name: string; displayName?: string | null }[];
  superuser: boolean;
  switcherApps?: readonly ConfiguredPluginPage[];
  activeApp?: ConfiguredPluginPage | null;
  badges?: Record<string, PluginPageBadgeResponse>;
  iconStyle?: CollectionIconStyle;
  canConfigureNavigation?: boolean;
}) {
  const copy = useUiCopy();
  const { t, locale } = useTranslations();
  const router = useRouter();

  const state = useWorkspace();
  const { isMobile, setOpenMobile } = useSidebar();
  const [editor, setEditor] = useState<{ workspace: Workspace | null } | null>(
    null,
  );
  if (!state) {
    return null;
  }

  const showingActiveApp = Boolean(
    activeApp && activeApp.effectivePlacement === "switcher",
  );
  const activeAccent = state.active ? workspaceAccent(state.active) : null;
  const activeSubtitle = showingActiveApp
    ? locale === "ru"
      ? "Приложение"
      : "App"
    : state.active?.description?.trim()
      ? state.active.description.trim()
      : state.active
        ? `${state.active.collections.length} ${locale === "ru" ? "колл." : "collections"}`
        : `${collections.length} ${locale === "ru" ? "таблиц" : "collections"}`;

  function selectWorkspace(id: string | null) {
    if (isMobile) {
      setOpenMobile(false);
    }
    void state?.select(id);
    if (activeApp) {
      const target = id ? `/?workspace=${encodeURIComponent(id)}` : "/";
      router.push(target);
    }
  }

  function selectApp(href: string) {
    if (isMobile) {
      setOpenMobile(false);
    }
    const target = state?.active?.id
      ? `${href}${href.includes("?") ? "&" : "?"}workspace=${encodeURIComponent(state.active.id)}`
      : href;
    router.push(target);
  }

  return (
    <>
      <SidebarMenu>
        <SidebarMenuItem>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <SidebarMenuButton
                size="lg"
                tooltip={
                  showingActiveApp && activeApp
                    ? activeApp.title
                    : state.active?.name || copy("Все коллекции")
                }
                aria-label={copy("Переключить workspace")}
                disabled={state.pending}
                className="rounded-xl border border-sidebar-border/80 bg-card/70 px-2 transition-colors hover:bg-sidebar-accent/70 group-data-[collapsible=icon]:border-transparent group-data-[collapsible=icon]:bg-transparent group-data-[collapsible=icon]:p-0! data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
              >
                {showingActiveApp && activeApp ? (
                  <AppIconBadge
                    icon={activeApp.icon}
                    namespace={activeApp.namespace}
                    id={activeApp.id}
                    iconStyle={iconStyle}
                    size="sm"
                    className="size-8 rounded-lg"
                  />
                ) : state.active && activeAccent ? (
                  <span
                    style={{
                      backgroundColor: activeAccent.activeTileBg,
                      color: activeAccent.fg,
                      boxShadow: `inset 0 0 0 1px ${activeAccent.ring}`,
                    }}
                    className="flex aspect-square size-8 shrink-0 items-center justify-center rounded-lg text-xs font-semibold"
                  >
                    {state.active.icon ? (
                      <DynamicLucideIcon
                        name={state.active.icon}
                        className="size-4"
                        aria-hidden="true"
                      />
                    ) : (
                      workspaceMonogram(state.active.name)
                    )}
                  </span>
                ) : (
                  <span className="flex aspect-square size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                    <Layers3 className="size-4" />
                  </span>
                )}
                <span className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-semibold">
                    {showingActiveApp && activeApp
                      ? activeApp.title
                      : state.active?.name || copy("Все коллекции")}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    {activeSubtitle}
                  </span>
                </span>
                <ChevronsUpDown className="ml-auto size-4 text-muted-foreground" />
              </SidebarMenuButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              side={isMobile ? "bottom" : "right"}
              align="start"
              sideOffset={8}
              className="w-(--radix-dropdown-menu-trigger-width) min-w-68 rounded-xl p-1.5"
            >
              <DropdownMenuLabel className="px-2 py-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                {copy("Рабочие пространства")}
              </DropdownMenuLabel>
              <DropdownMenuItem
                className="gap-2.5 rounded-lg p-2"
                onSelect={() => selectWorkspace(null)}
              >
                <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
                  <Layers3 className="size-3.5" />
                </span>
                <span className="min-w-0 flex-1 truncate">
                  {copy("Все коллекции")}
                </span>
                {!state.active && !showingActiveApp && (
                  <Check className="ml-auto size-4" />
                )}
              </DropdownMenuItem>
              <div className="max-h-56 overflow-auto">
                {state.workspaces.map((workspace) => {
                  const accent = workspaceAccent(workspace);
                  const isCurrent =
                    !showingActiveApp && state.active?.id === workspace.id;
                  return (
                    <DropdownMenuItem
                      key={workspace.id}
                      className="gap-2.5 rounded-lg p-2"
                      onSelect={() => selectWorkspace(workspace.id)}
                    >
                      <span
                        style={{
                          backgroundColor: accent.tileBg,
                          color: accent.fg,
                        }}
                        className="flex size-6 shrink-0 items-center justify-center rounded-md text-[10px] font-semibold"
                      >
                        {workspace.icon ? (
                          <DynamicLucideIcon
                            name={workspace.icon}
                            className="size-3.5"
                            aria-hidden="true"
                          />
                        ) : (
                          workspaceMonogram(workspace.name)
                        )}
                      </span>
                      <span className="min-w-0 flex-1 truncate">
                        {workspace.name}
                      </span>
                      {isCurrent && <Check className="ml-auto size-4" />}
                    </DropdownMenuItem>
                  );
                })}
              </div>

              {switcherApps.length > 0 && (
                <>
                  <DropdownMenuSeparator className="my-1.5" />
                  <DropdownMenuLabel className="px-2 py-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                    {t("nav.apps")}
                  </DropdownMenuLabel>
                  <div className="max-h-60 overflow-auto space-y-0.5">
                    {switcherApps.map((page) => {
                      const badge = badges[page.href];
                      const badgeText = formatBadge(badge);
                      const isCurrent = activeApp?.href === page.href;

                      return (
                        <DropdownMenuItem
                          key={page.href}
                          className="gap-2.5 rounded-lg p-2"
                          onSelect={() => selectApp(page.href)}
                        >
                          <AppIconBadge
                            icon={page.icon}
                            namespace={page.namespace}
                            id={page.id}
                            iconStyle={iconStyle}
                            size="xs"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[13px] font-medium leading-tight">
                              {page.title}
                            </span>
                            {page.description && (
                              <span className="block truncate text-[11px] text-muted-foreground">
                                {page.description}
                              </span>
                            )}
                          </span>
                          {badgeText && (
                            <span
                              className={cn(
                                "ml-1 inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full border px-1.5 text-[10.5px] font-medium leading-none tabular-nums",
                                badgeToneClasses(badge?.tone),
                              )}
                            >
                              {badgeText}
                            </span>
                          )}
                          {isCurrent && (
                            <Check className="ml-0.5 size-3.5 shrink-0" />
                          )}
                        </DropdownMenuItem>
                      );
                    })}
                  </div>
                </>
              )}

              {(superuser || canConfigureNavigation) && (
                <>
                  <DropdownMenuSeparator className="my-1.5" />
                  {superuser && (
                    <DropdownMenuItem
                      className="gap-2 rounded-lg"
                      onSelect={() => setEditor({ workspace: null })}
                    >
                      <Plus className="size-4" />
                      {copy("Новый workspace")}
                    </DropdownMenuItem>
                  )}
                  {superuser && state.active && (
                    <DropdownMenuItem
                      className="gap-2 rounded-lg"
                      onSelect={() => setEditor({ workspace: state.active })}
                    >
                      <Settings2 className="size-4" />
                      {copy("Настроить workspace")}
                    </DropdownMenuItem>
                  )}
                  {canConfigureNavigation && (
                    <DropdownMenuItem
                      className="gap-2 rounded-lg"
                      onSelect={() => {
                        if (isMobile) setOpenMobile(false);
                        router.push("/admin/settings/plugins?tab=navigation");
                      }}
                    >
                      <SlidersHorizontal className="size-4" />
                      {locale === "ru"
                        ? "Настроить меню расширений"
                        : "Configure extensions menu"}
                    </DropdownMenuItem>
                  )}
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </SidebarMenuItem>
      </SidebarMenu>
      {state.error && (
        <p
          role="alert"
          className="px-2 text-xs text-destructive group-data-[collapsible=icon]:sr-only"
        >
          {state.error}
        </p>
      )}
      {editor && (
        <WorkspaceEditor
          key={editor.workspace?.id || "new"}
          workspace={editor.workspace}
          collections={collections}
          onClose={() => setEditor(null)}
          onChanged={state.reload}
        />
      )}
    </>
  );
}
