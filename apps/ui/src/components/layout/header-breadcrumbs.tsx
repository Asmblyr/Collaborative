"use client";

import { ChevronRight, Puzzle } from "lucide-react";
import { WorkspaceLink as Link } from "@/components/workspaces/workspace-link";
import { useTranslations } from "@asmblyr-collaborative/kit/ui/i18n";
import { useWorkspace } from "@/components/workspaces/workspace-provider";
import {
  CollectionIcon,
  DynamicLucideIcon,
  resolveAppTint,
  tintIconStyle,
} from "./lucide-icon";
import { useNavigationSettings } from "./navigation-settings-provider";
import { pageTitle } from "./page-title";
import { workspaceAccent } from "@/lib/workspace-accent";
import type { ResolvedPluginPage } from "@/components/plugins/plugin-nav-types";
import type { CollectionFolder } from "@/components/items/types";
import type { NavCollection } from "./admin-navigation";
import {
  settingsCatalog,
  integrationSettingsEntry,
  settingsHref,
} from "@/components/admin/settings/sections";
import { useUiCopy } from "@/lib/ui-copy";

export function HeaderBreadcrumbs({
  pathname,
  currentCollection,
  folders,
  pluginPage,
}: {
  pathname: string;
  currentCollection?: NavCollection;
  folders: readonly CollectionFolder[];
  pluginPage?: ResolvedPluginPage;
}) {
  const copy = useUiCopy();
  const { t } = useTranslations();
  const workspace = useWorkspace();
  const { settings: navSettings } = useNavigationSettings();
  const activeWorkspace = workspace?.active ?? null;
  const activeAccent = activeWorkspace
    ? workspaceAccent(activeWorkspace)
    : null;

  const isExtension = pathname.startsWith("/extensions/");
  const isSettings = pathname.startsWith("/admin/settings");

  const folder = currentCollection?.folderId
    ? folders.find((entry) => entry.id === currentCollection.folderId)
    : undefined;

  const settingsSection = isSettings
    ? [...settingsCatalog, integrationSettingsEntry].find(
        (entry) => settingsHref(entry.id) === pathname,
      )
    : undefined;

  const currentLabel =
    pluginPage?.title ??
    (settingsSection
      ? t(`admin.${settingsSection.id}`, copy(settingsSection.title))
      : pageTitle(pathname, currentCollection, t, copy));

  const showWorkspacePrefix = Boolean(activeWorkspace && pathname !== "/");

  return (
    <nav
      aria-label="Breadcrumb"
      className="flex min-w-0 items-center gap-1.5 text-sm"
    >
      <ol className="flex min-w-0 items-center gap-1.5">
        {showWorkspacePrefix && activeWorkspace && activeAccent && (
          <li className="hidden min-w-0 items-center gap-1.5 sm:flex">
            <Link
              href="/"
              className="inline-flex min-w-0 max-w-36 items-center gap-1.5 rounded-md px-1.5 py-0.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <span
                aria-hidden="true"
                style={{ backgroundColor: activeAccent.solid }}
                className="size-2 shrink-0 rounded-full"
              />
              <span className="truncate">{activeWorkspace.name}</span>
            </Link>
            <ChevronRight
              aria-hidden="true"
              className="size-3.5 shrink-0 text-muted-foreground/60"
            />
          </li>
        )}

        {isExtension && (
          <li className="hidden min-w-0 items-center gap-1.5 sm:flex">
            <Link
              href="/"
              className="truncate text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              {pluginPage?.group || t("nav.apps")}
            </Link>
            <ChevronRight
              aria-hidden="true"
              className="size-3.5 shrink-0 text-muted-foreground/60"
            />
          </li>
        )}

        {folder && (
          <li className="hidden min-w-0 items-center gap-1.5 md:flex">
            <span className="max-w-32 truncate text-xs font-medium text-muted-foreground">
              {folder.name}
            </span>
            <ChevronRight
              aria-hidden="true"
              className="size-3.5 shrink-0 text-muted-foreground/60"
            />
          </li>
        )}

        {settingsSection && (
          <li className="hidden min-w-0 items-center gap-1.5 sm:flex">
            <Link
              href="/admin/settings"
              className="truncate text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              {t("admin.title")}
            </Link>
            <ChevronRight
              aria-hidden="true"
              className="size-3.5 shrink-0 text-muted-foreground/60"
            />
          </li>
        )}

        <li className="flex min-w-0 items-center gap-1.5">
          {pluginPage && (
            <DynamicLucideIcon
              name={pluginPage.icon}
              fallback={Puzzle}
              aria-hidden="true"
              style={tintIconStyle(
                resolveAppTint(pluginPage),
                navSettings.iconStyle,
              )}
              className="size-4 shrink-0 text-foreground"
            />
          )}
          {!pluginPage && currentCollection && (
            <CollectionIcon
              collection={currentCollection}
              customIcons={navSettings.collectionIcons}
              iconStyle={navSettings.iconStyle}
              aria-hidden="true"
              className="size-4 shrink-0 text-muted-foreground"
            />
          )}
          <span
            aria-current="page"
            className="truncate font-medium text-foreground"
          >
            {currentLabel}
          </span>
        </li>
      </ol>
    </nav>
  );
}
