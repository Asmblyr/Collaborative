"use client";

import { ArrowRight, Database, LayoutGrid, Puzzle } from "lucide-react";
import type { CollectionIconStyle } from "@asmblyr-collaborative/contracts";
import { WorkspaceLink as Link } from "@/components/workspaces/workspace-link";
import { useTranslations } from "@asmblyr-collaborative/kit/ui/i18n";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  AppIconBadge,
  DynamicLucideIcon,
} from "@/components/layout/lucide-icon";
import { badgeToneClasses } from "@/components/plugins/use-plugin-badges";
import type { PluginPageBadgeResponse } from "@/components/plugins/plugin-nav-types";
import type { ConfiguredPluginPage } from "@/components/plugins/plugin-nav-model";
import { useUiCopy } from "@/lib/ui-copy";
import { cn } from "@/lib/utils";
import { useState } from "react";

function formatBadgeText(badge?: PluginPageBadgeResponse): string | null {
  if (!badge) return null;
  if (badge.label) return badge.label;
  if (badge.count !== undefined && badge.count > 0) {
    return badge.count > 99 ? "99+" : String(badge.count);
  }
  return null;
}

/**
 * Horizontal top pill tabs rendered in the shell header
 * when one or more extension pages are assigned to `topbar` placement.
 */
export function HeaderExtensionTabs({
  pages,
  pathname,
  badges = {},
}: {
  pages: readonly ConfiguredPluginPage[];
  pathname: string;
  badges?: Record<string, PluginPageBadgeResponse>;
}) {
  const copy = useUiCopy();
  const { locale } = useTranslations();
  const isDataArea = !pathname.startsWith("/extensions/");

  if (pages.length === 0) {
    return null;
  }

  return (
    <nav
      aria-label={
        locale === "ru" ? "Разделы и приложения" : "Sections and apps"
      }
      className="flex min-w-0 items-center gap-1 overflow-x-auto no-scrollbar"
    >
      <Link
        href="/"
        aria-current={isDataArea ? "page" : undefined}
        className={cn(
          "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] transition-colors",
          isDataArea
            ? "bg-accent font-medium text-foreground"
            : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
        )}
      >
        <Database
          className="size-3.5 shrink-0"
          aria-hidden="true"
        />
        <span>{copy("Данные")}</span>
      </Link>

      {pages.map((page) => {
        const active =
          pathname === page.href || pathname.startsWith(`${page.href}/`);
        const badge = badges[page.href];
        const badgeText = formatBadgeText(badge);

        return (
          <Link
            key={page.href}
            href={page.href}
            aria-current={active ? "page" : undefined}
            title={page.description || page.title}
            className={cn(
              "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] transition-colors",
              active
                ? "bg-accent font-medium text-foreground"
                : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
            )}
          >
            <DynamicLucideIcon
              name={page.icon}
              fallback={Puzzle}
              className="size-3.5 shrink-0"
              aria-hidden="true"
            />
            <span className="max-w-36 truncate">{page.title}</span>
            {badgeText && (
              <span
                className={cn(
                  "inline-flex h-4.5 min-w-4.5 shrink-0 items-center justify-center rounded-full border px-1.5 text-[10.5px] font-medium leading-none tabular-nums",
                  badgeToneClasses(badge?.tone),
                )}
              >
                {badgeText}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

/**
 * Compact Bento App Launcher (`⊞`) rendered in the shell header
 * when one or more extension pages are assigned to `launcher` placement.
 */
export function HeaderExtensionLauncher({
  pages,
  pathname,
  badges = {},
  iconStyle = "tinted",
}: {
  pages: readonly ConfiguredPluginPage[];
  pathname: string;
  badges?: Record<string, PluginPageBadgeResponse>;
  iconStyle?: CollectionIconStyle;
}) {
  const { t, locale } = useTranslations();
  const [open, setOpen] = useState(false);

  if (pages.length === 0) {
    return null;
  }

  const hasAlert = pages.some((page) => {
    const badge = badges[page.href];
    return Boolean(badge && ((badge.count ?? 0) > 0 || badge.label));
  });
  const onExtension = pathname.startsWith("/extensions/");

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={t("nav.apps")}
          className={cn(
            "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            open && "bg-accent",
          )}
        >
          <LayoutGrid
            className="size-3.5 text-muted-foreground"
            aria-hidden="true"
          />
          <span className="hidden sm:inline">{t("nav.apps")}</span>
          {hasAlert && (
            <span
              className="size-1.5 rounded-full bg-status-warn"
              aria-hidden="true"
            />
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        className="w-80 rounded-2xl p-3"
      >
        <div className="mb-2 flex items-center justify-between border-b border-border/70 px-1 pb-2">
          <span className="text-xs font-semibold text-foreground">
            {t("nav.apps")}
          </span>
          <span className="text-[11px] tabular-nums text-muted-foreground">
            {pages.length}
          </span>
        </div>
        <div className="space-y-1.5">
          {pages.map((page) => {
            const active =
              pathname === page.href || pathname.startsWith(`${page.href}/`);
            const badge = badges[page.href];
            const badgeText = formatBadgeText(badge);

            return (
              <Link
                key={page.href}
                href={page.href}
                onClick={() => setOpen(false)}
                className={cn(
                  "group flex items-center gap-3 rounded-xl border border-transparent p-2 transition-colors hover:border-border hover:bg-accent/60",
                  active && "border-border bg-accent/70",
                )}
              >
                <AppIconBadge
                  icon={page.icon}
                  namespace={page.namespace}
                  id={page.id}
                  iconStyle={iconStyle}
                  size="sm"
                />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-[13px] font-medium text-foreground">
                      {page.title}
                    </span>
                    {badgeText && (
                      <span
                        className={cn(
                          "inline-flex h-4.5 min-w-4.5 shrink-0 items-center justify-center rounded-full border px-1.5 text-[10.5px] font-medium leading-none tabular-nums",
                          badgeToneClasses(badge?.tone),
                        )}
                      >
                        {badgeText}
                      </span>
                    )}
                  </span>
                  {page.description && (
                    <span className="block truncate text-[11.5px] text-muted-foreground">
                      {page.description}
                    </span>
                  )}
                </span>
                <ArrowRight
                  className="size-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
                  aria-hidden="true"
                />
              </Link>
            );
          })}
        </div>
        {onExtension && (
          <div className="mt-2 border-t border-border/70 pt-2">
            <Link
              href="/"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <Database
                className="size-3.5"
                aria-hidden="true"
              />
              <span>
                {locale === "ru"
                  ? "Вернуться к коллекциям данных"
                  : "Back to data collections"}
              </span>
            </Link>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
