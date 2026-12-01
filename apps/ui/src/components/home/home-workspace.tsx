"use client";

import { useMemo } from "react";
import { WorkspaceLink as Link } from "@/components/workspaces/workspace-link";
import { ArrowRight, Database, Settings2 } from "lucide-react";
import { Button } from "@asmblyr-collaborative/kit/ui/button";
import { useTranslations } from "@asmblyr-collaborative/kit/ui/i18n";
import type { Collection } from "@/components/items/types";
import { useLocalizedCatalog } from "@/components/items/use-localized-catalog";
import { useWorkspace } from "@/components/workspaces/workspace-provider";
import { PageHeader } from "@/components/layout/page-header";
import {
  AppIconBadge,
  CollectionIconBadge,
} from "@/components/layout/lucide-icon";
import { useNavigationSettings } from "@/components/layout/navigation-settings-provider";
import { usePluginPages } from "@/components/plugins/registry";
import { resolvePluginNavigation } from "@/components/plugins/plugin-nav-model";
import {
  badgeToneClasses,
  usePluginPageBadges,
} from "@/components/plugins/use-plugin-badges";
import { collectionHref } from "@/lib/item-location";
import { cn } from "@/lib/utils";

export function HomeWorkspace({
  collections,
  online,
  superuser,
  hasSettings,
}: {
  collections: Collection[];
  online: boolean;
  superuser: boolean;
  hasSettings: boolean;
}) {
  const { t } = useTranslations();
  const workspace = useWorkspace();
  const { settings: navSettings } = useNavigationSettings();
  const localized = useLocalizedCatalog(collections);
  const rawPluginPages = usePluginPages();
  const pluginNav = useMemo(
    () =>
      resolvePluginNavigation(rawPluginPages, navSettings, workspace?.active),
    [rawPluginPages, navSettings, workspace?.active],
  );
  const badges = usePluginPageBadges(rawPluginPages);
  // Display non-hidden apps for quick 1-click access from Home (except when already duplicated right above in topbar only? Keep all visible apps accessible cleanly).
  const displayApps = pluginNav.visible;

  const visible = localized.filter(
    (collection) =>
      !collection.hidden &&
      (collection.access.read ||
        collection.access.create ||
        collection.access.update) &&
      (!workspace || workspace.includes(collection.name)),
  );

  return (
    <section className="space-y-7">
      <PageHeader
        title={t("nav.home")}
        description={workspace?.active?.name ?? t("home.description")}
      >
        {superuser && (
          <Button
            asChild
            variant="outline"
            size="sm"
            className="rounded-full"
          >
            <Link href="/admin/collections">
              <Database aria-hidden />
              {t("home.manageCollections")}
            </Link>
          </Button>
        )}
        {hasSettings && (
          <Button
            asChild
            variant="ghost"
            size="sm"
            className="rounded-full"
          >
            <Link href="/admin/settings">
              <Settings2 aria-hidden />
              {t("nav.admin")}
            </Link>
          </Button>
        )}
      </PageHeader>
      {displayApps.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            {t("nav.apps")}
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {displayApps.map((page) => {
              const badge = badges[page.href];
              const badgeText =
                badge?.label ??
                (badge?.count !== undefined && badge.count > 0
                  ? badge.count > 99
                    ? "99+"
                    : String(badge.count)
                  : null);
              return (
                <li
                  key={page.href}
                  className="min-w-0"
                >
                  <Link
                    href={page.href}
                    className="group flex items-center gap-3.5 rounded-2xl border border-border bg-card p-4 transition-all hover:border-foreground/20 hover:bg-accent/50 focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <AppIconBadge
                      icon={page.icon}
                      namespace={page.namespace}
                      id={page.id}
                      iconStyle={navSettings.iconStyle}
                      size="md"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium text-foreground">
                          {page.title}
                        </span>
                        {badgeText && (
                          <span
                            className={cn(
                              "inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full border px-1.5 text-[11px] font-medium leading-none tabular-nums",
                              badgeToneClasses(badge?.tone),
                            )}
                          >
                            {badgeText}
                          </span>
                        )}
                      </span>
                      {page.description && (
                        <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                          {page.description}
                        </span>
                      )}
                    </span>
                    <ArrowRight
                      className="size-4 shrink-0 text-muted-foreground transition-all group-hover:translate-x-0.5 group-hover:text-foreground"
                      aria-hidden="true"
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {!online ? (
        <p
          role="alert"
          className="rounded-xl border p-4 text-sm text-muted-foreground"
        >
          {t("home.offline")}
        </p>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              {t("home.collections")}
            </h2>
            {visible.length > 0 && (
              <span className="text-xs tabular-nums text-muted-foreground">
                {visible.length}
              </span>
            )}
          </div>
          {visible.length === 0 ? (
            <p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
              {superuser ? t("home.emptyAdmin") : t("home.empty")}
            </p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {visible.map((collection) => (
                <li
                  key={collection.name}
                  className="min-w-0"
                >
                  <Link
                    href={collectionHref(collection.name)}
                    className="group flex items-center gap-3.5 rounded-2xl border border-border bg-card p-4 transition-all hover:border-foreground/20 hover:bg-accent/50 focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <CollectionIconBadge
                      collection={collection}
                      customIcons={navSettings.collectionIcons}
                      iconStyle={navSettings.iconStyle}
                      size="md"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-foreground">
                        {collection.displayName || collection.name}
                      </span>
                      {collection.displayName &&
                        collection.displayName !== collection.name && (
                          <span className="mt-0.5 block truncate font-mono text-xs text-muted-foreground">
                            {collection.name}
                          </span>
                        )}
                    </span>
                    <ArrowRight
                      className="size-4 shrink-0 text-muted-foreground transition-all group-hover:translate-x-0.5 group-hover:text-foreground"
                      aria-hidden="true"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
