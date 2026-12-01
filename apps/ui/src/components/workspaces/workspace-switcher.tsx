"use client";

import { useState } from "react";
import { Check, ChevronsUpDown, Layers3, Plus, Settings2 } from "lucide-react";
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
import { DynamicLucideIcon } from "@/components/layout/lucide-icon";
import { workspaceAccent, workspaceMonogram } from "@/lib/workspace-accent";
import type { Workspace } from "@/lib/workspaces";
import { useWorkspace } from "./workspace-provider";
import { WorkspaceEditor } from "./workspace-editor";
import { useUiCopy } from "@/lib/ui-copy";

export function WorkspaceSwitcher({
  collections,
  superuser,
}: {
  collections: { name: string; displayName?: string | null }[];
  superuser: boolean;
}) {
  const copy = useUiCopy();
  const { locale } = useTranslations();

  const state = useWorkspace();
  const { isMobile, setOpenMobile } = useSidebar();
  const [editor, setEditor] = useState<{ workspace: Workspace | null } | null>(
    null,
  );
  if (!state) {
    return null;
  }

  const activeAccent = state.active ? workspaceAccent(state.active) : null;
  const activeSubtitle = state.active?.description?.trim()
    ? state.active.description.trim()
    : state.active
      ? `${state.active.collections.length} ${locale === "ru" ? "колл." : "collections"}`
      : copy("Рабочие пространства");

  function selectWorkspace(id: string | null) {
    if (isMobile) {
      setOpenMobile(false);
    }
    void state?.select(id);
  }
  return (
    <>
      <SidebarMenu>
        <SidebarMenuItem>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <SidebarMenuButton
                size="lg"
                aria-label={copy("Переключить workspace")}
                disabled={state.pending}
                className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
              >
                {state.active && activeAccent ? (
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
                  <span className="flex aspect-square size-8 shrink-0 items-center justify-center rounded-lg bg-primary/12 text-primary">
                    <Layers3 className="size-4" />
                  </span>
                )}
                <span className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-semibold">
                    {state.active?.name || copy("Все коллекции")}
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
              sideOffset={4}
              className="w-(--radix-dropdown-menu-trigger-width) min-w-64 rounded-lg"
            >
              <DropdownMenuLabel className="text-xs text-muted-foreground">
                {copy("Рабочие пространства")}
              </DropdownMenuLabel>
              <DropdownMenuItem
                className="gap-2 p-2"
                onSelect={() => selectWorkspace(null)}
              >
                <span className="flex size-6 items-center justify-center rounded-sm border bg-primary/10 text-primary">
                  <Layers3 className="size-3.5" />
                </span>
                {copy("Все коллекции")}
                {!state.active && <Check className="ml-auto" />}
              </DropdownMenuItem>
              <div className="max-h-72 overflow-auto">
                {state.workspaces.map((workspace) => {
                  const accent = workspaceAccent(workspace);
                  return (
                    <DropdownMenuItem
                      key={workspace.id}
                      onSelect={() => selectWorkspace(workspace.id)}
                    >
                      <span
                        style={{
                          backgroundColor: accent.tileBg,
                          color: accent.fg,
                        }}
                        className="flex size-6 shrink-0 items-center justify-center rounded-sm text-[10px] font-semibold"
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
                      <span className="truncate">{workspace.name}</span>
                      {state.active?.id === workspace.id && (
                        <Check className="ml-auto" />
                      )}
                    </DropdownMenuItem>
                  );
                })}
              </div>
              {superuser && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onSelect={() => setEditor({ workspace: null })}
                  >
                    <Plus />
                    {copy("Новый workspace")}
                  </DropdownMenuItem>
                  {state.active && (
                    <DropdownMenuItem
                      onSelect={() => setEditor({ workspace: state.active })}
                    >
                      <Settings2 />
                      {copy("Настроить workspace")}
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
