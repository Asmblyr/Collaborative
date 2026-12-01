"use client";

import { Puzzle } from "lucide-react";
import type { CollectionIconStyle } from "@asmblyr-collaborative/contracts";
import { WorkspaceLink as Link } from "@/components/workspaces/workspace-link";
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import {
  DynamicLucideIcon,
  resolveAppTint,
  tintIconStyle,
} from "@/components/layout/lucide-icon";
import { badgeToneClasses } from "./use-plugin-badges";
import type { PluginPageBadgeResponse } from "./plugin-nav-types";
import type { ConfiguredPluginPage } from "./plugin-nav-model";
import { useTranslations } from "@asmblyr-collaborative/kit/ui/i18n";
import { cn } from "@/lib/utils";

function PluginNavRow({
  page,
  active,
  badge,
  iconStyle,
  onNavigate,
}: {
  page: ConfiguredPluginPage;
  active: boolean;
  badge?: PluginPageBadgeResponse;
  iconStyle: CollectionIconStyle;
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
  const tint = resolveAppTint(page);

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
            style={tintIconStyle(tint, iconStyle)}
            className={cn(
              "size-4 shrink-0 transition-colors",
              iconStyle === "mono" &&
                (active ? "text-foreground" : "text-muted-foreground"),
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

/**
 * Renders extension pages assigned to `sidebar` placement.
 * When extensions are routed to Switcher, Top Tabs, Launcher, or Hidden, renders nothing.
 */
export function PluginNavigation({
  pages,
  pathname,
  onNavigate,
  badges = {},
  iconStyle = "tinted",
}: {
  pages: readonly ConfiguredPluginPage[];
  pathname: string;
  onNavigate(): void;
  badges?: Record<string, PluginPageBadgeResponse>;
  iconStyle?: CollectionIconStyle;
}) {
  const { t } = useTranslations();

  if (pages.length === 0) {
    return null;
  }

  return (
    <SidebarGroup>
      <SidebarGroupLabel className="mb-1 text-[11px] font-medium uppercase tracking-wider">
        {t("nav.apps")}
      </SidebarGroupLabel>
      <SidebarMenu>
        {pages.map((page) => (
          <PluginNavRow
            key={page.href}
            page={page}
            active={
              pathname === page.href || pathname.startsWith(`${page.href}/`)
            }
            badge={badges[page.href]}
            iconStyle={iconStyle}
            onNavigate={onNavigate}
          />
        ))}
      </SidebarMenu>
    </SidebarGroup>
  );
}
