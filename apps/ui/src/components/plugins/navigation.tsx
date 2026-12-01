"use client";

import { useState } from "react";
import { ChevronRight, Puzzle } from "lucide-react";
import { Collapsible } from "radix-ui";
import { WorkspaceLink as Link } from "@/components/workspaces/workspace-link";
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { useWorkspace } from "@/components/workspaces/workspace-provider";
import { DynamicLucideIcon } from "@/components/layout/lucide-icon";
import { usePluginPages } from "./registry";
import { partitionPluginPages } from "./plugin-nav-model";
import { badgeToneClasses } from "./use-plugin-badges";
import type {
  PluginPageBadgeResponse,
  ResolvedPluginPage,
} from "./plugin-nav-types";
import { useTranslations } from "@asmblyr-collaborative/kit/ui/i18n";
import { cn } from "@/lib/utils";

function PluginNavRow({
  page,
  active,
  badge,
  onNavigate,
}: {
  page: ResolvedPluginPage;
  active: boolean;
  badge?: PluginPageBadgeResponse;
  onNavigate(): void;
}) {
  const badgeText =
    badge?.label ??
    (badge?.count !== undefined && badge.count > 0
      ? badge.count > 99
        ? "99+"
        : String(badge.count)
      : null);

  const tooltip = page.description
    ? `${page.title} — ${page.description}`
    : page.title;

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        asChild
        isActive={active}
        tooltip={tooltip}
      >
        <Link
          href={page.href}
          onClick={onNavigate}
          aria-current={active ? "page" : undefined}
          title={page.description || undefined}
        >
          <DynamicLucideIcon
            name={page.icon}
            fallback={Puzzle}
            aria-hidden="true"
            className={cn(
              "size-4 shrink-0 transition-colors",
              active ? "text-primary" : "text-muted-foreground",
            )}
          />
          <span className="min-w-0 flex-1 truncate">{page.title}</span>
          {badgeText && (
            <span
              aria-label={badgeText}
              className={cn(
                "ml-auto inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full border px-1.5 text-[11px] font-medium leading-none tabular-nums",
                badgeToneClasses(badge?.tone),
              )}
            >
              {badgeText}
            </span>
          )}
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

export function PluginNavigation({
  pathname,
  onNavigate,
  badges = {},
}: {
  pathname: string;
  onNavigate(): void;
  badges?: Record<string, PluginPageBadgeResponse>;
}) {
  const { t, locale } = useTranslations();
  const workspace = useWorkspace();
  const pages = usePluginPages();
  const [otherOpen, setOtherOpen] = useState(false);

  if (pages.length === 0) {
    return null;
  }

  const { primary, secondary } = partitionPluginPages(pages, workspace?.active);
  const secondaryContainsActive = secondary.some(
    (page) => pathname === page.href || pathname.startsWith(`${page.href}/`),
  );
  const showOtherOpen = otherOpen || secondaryContainsActive;

  return (
    <SidebarGroup>
      <SidebarGroupLabel className="mb-1 text-[11px] font-medium uppercase tracking-wider">
        {t("nav.apps")}
      </SidebarGroupLabel>

      {primary.map((group) => (
        <div
          key={group.key}
          className="mb-1.5 last:mb-0"
        >
          {group.label && (
            <p className="px-2 pb-1 pt-1 text-[11px] font-medium text-muted-foreground/80">
              {group.label}
            </p>
          )}
          <SidebarMenu>
            {group.pages.map((page) => (
              <PluginNavRow
                key={page.href}
                page={page}
                active={
                  pathname === page.href || pathname.startsWith(`${page.href}/`)
                }
                badge={badges[page.href]}
                onNavigate={onNavigate}
              />
            ))}
          </SidebarMenu>
        </div>
      ))}

      {secondary.length > 0 && (
        <Collapsible.Root
          open={showOtherOpen}
          onOpenChange={setOtherOpen}
          className={primary.length > 0 ? "mt-1.5" : undefined}
        >
          <Collapsible.Trigger asChild>
            <button
              type="button"
              className="flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-sidebar-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
            >
              <ChevronRight
                aria-hidden="true"
                className={cn(
                  "size-3.5 shrink-0 transition-transform",
                  showOtherOpen && "rotate-90",
                )}
              />
              <span className="truncate">
                {locale === "ru" ? "Другие приложения" : "Other apps"}
              </span>
              <span className="ml-auto text-[11px] tabular-nums opacity-75">
                {secondary.length}
              </span>
            </button>
          </Collapsible.Trigger>
          <Collapsible.Content className="pt-0.5">
            <SidebarMenu>
              {secondary.map((page) => (
                <PluginNavRow
                  key={page.href}
                  page={page}
                  active={
                    pathname === page.href ||
                    pathname.startsWith(`${page.href}/`)
                  }
                  badge={badges[page.href]}
                  onNavigate={onNavigate}
                />
              ))}
            </SidebarMenu>
          </Collapsible.Content>
        </Collapsible.Root>
      )}
    </SidebarGroup>
  );
}
