"use client";

import type {
  NavigationSettings,
  SettingsSection,
} from "@asmblyr-collaborative/contracts";
import { Button } from "@asmblyr-collaborative/kit/ui/button";
import { useLocalizedNavigation } from "./use-localized-navigation";
import { isCollectionPath } from "@/lib/item-location";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { CollectionFolder } from "@/components/items/types";
import type { SessionUser } from "@/lib/session";
import { LogoutButton } from "@/components/auth/logout-button";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { AccountTheme } from "@/components/settings/account-theme";
import {
  PluginRegistryProvider,
  usePluginPages,
} from "@/components/plugins/registry";
import { usePluginPageBadges } from "@/components/plugins/use-plugin-badges";
import { resolvePluginNavigation } from "@/components/plugins/plugin-nav-model";
import {
  PluginFeedbackProviders,
  PluginToastEventBridge,
} from "@/components/plugins/plugin-router-host";
import { NoAccessLayout } from "./no-access-layout";
import { HeaderBreadcrumbs } from "./header-breadcrumbs";
import {
  HeaderExtensionLauncher,
  HeaderExtensionTabs,
} from "./header-extension-controls";
import {
  NavigationSettingsProvider,
  useNavigationSettings,
} from "./navigation-settings-provider";
import { SearchControl } from "@/components/layout/search-control";
import { CommandPalette } from "@/components/layout/command-palette";
import type { WorkspaceSnapshot } from "@/lib/workspaces";
import {
  WorkspaceProvider,
  useWorkspace,
} from "@/components/workspaces/workspace-provider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AssistantWidget } from "@/components/assistant/assistant-widget";
import { FileLibraryAccess } from "@/components/files/file-access";
import { AssistantContextProvider } from "@/components/assistant/assistant-context";
import { AssistantHostProvider } from "@/components/assistant/assistant-host";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { useUiCopy } from "@/lib/ui-copy";
import { cn } from "@/lib/utils";
import { AdminNavigation, type NavCollection } from "./admin-navigation";

function AdminShellWorkspace({
  children,
  collections,
  folders,
  user,
  defaultOpen,
  settingsSections,
}: {
  children: React.ReactNode;
  collections: NavCollection[];
  folders: CollectionFolder[];
  user: SessionUser | null;
  settingsSections: SettingsSection[];
  defaultOpen: boolean;
}) {
  const copy = useUiCopy();
  const pathname = usePathname();
  const contentScrollRef = useRef<HTMLElement>(null);
  const [commandOpen, setCommandOpen] = useState(false);

  const workspace = useWorkspace();
  const { settings: navSettings } = useNavigationSettings();

  const currentCollection = collections.find(({ name }) =>
    isCollectionPath(pathname, name),
  );
  const rawPluginPages = usePluginPages();
  const pluginNav = useMemo(
    () =>
      resolvePluginNavigation(rawPluginPages, navSettings, workspace?.active),
    [rawPluginPages, navSettings, workspace?.active],
  );
  const activePluginPage = pluginNav.all.find(
    (page) => pathname === page.href || pathname.startsWith(`${page.href}/`),
  );
  const isPluginRoute = pathname.startsWith("/extensions/");
  const badges = usePluginPageBadges(rawPluginPages);

  useEffect(() => {
    if (!currentCollection && !window.location.hash) {
      contentScrollRef.current?.scrollTo({ top: 0, behavior: "instant" });
    }
  }, [currentCollection, pathname]);

  let searchScopeKey = "global";
  if (currentCollection) {
    searchScopeKey = `collection:${currentCollection.name}`;
  } else if (pathname === "/files") {
    searchScopeKey = "files";
  }

  return (
    <SidebarProvider defaultOpen={defaultOpen}>
      <AdminNavigation
        collections={collections}
        folders={folders}
        user={user}
        settingsSections={settingsSections}
        badges={badges}
        switcherApps={pluginNav.switcher}
        sidebarApps={pluginNav.sidebar}
        activeApp={activePluginPage ?? null}
      />
      <SidebarInset className="h-dvh min-w-0 overflow-hidden">
        <header className="flex min-h-14 shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b bg-background/85 px-4 py-3 backdrop-blur-md sm:flex-nowrap sm:px-6 sm:py-0 md:rounded-t-[inherit]">
          <SidebarTrigger aria-label={copy("Переключить боковое меню")} />
          <span
            className="h-4 w-px bg-border"
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1">
            {pluginNav.topbar.length > 0 ? (
              <HeaderExtensionTabs
                pages={pluginNav.topbar}
                pathname={pathname}
                badges={badges}
              />
            ) : (
              <HeaderBreadcrumbs
                pathname={pathname}
                currentCollection={currentCollection}
                folders={folders}
                pluginPage={activePluginPage}
              />
            )}
          </div>
          <div className="order-last flex w-full items-center gap-2.5 sm:order-none sm:ml-auto sm:w-auto">
            <Suspense fallback={<div className="h-8 flex-1 sm:w-64 lg:w-80" />}>
              <SearchControl
                key={searchScopeKey}
                collections={collections}
                localLabel={
                  pathname === "/files"
                    ? copy("файлах")
                    : currentCollection?.readable
                      ? (currentCollection.displayName ?? undefined)
                      : undefined
                }
                collection={
                  currentCollection?.readable
                    ? currentCollection.name
                    : undefined
                }
                onOpenCommandPalette={() => setCommandOpen(true)}
              />
            </Suspense>
            {pluginNav.launcher.length > 0 && (
              <HeaderExtensionLauncher
                pages={pluginNav.launcher}
                pathname={pathname}
                badges={badges}
                iconStyle={navSettings.iconStyle}
              />
            )}
            {user && (
              <NotificationBell
                key={user.id}
                collections={collections}
              />
            )}
          </div>
        </header>
        <main
          ref={contentScrollRef}
          className={cn(
            "w-full flex-1",
            currentCollection
              ? "mx-auto flex min-h-0 max-w-[160rem] flex-col overflow-hidden px-4 py-6 sm:px-6 2xl:px-10"
              : isPluginRoute
                ? "@container flex min-h-0 flex-col overflow-y-auto"
                : "min-h-0 overflow-y-auto",
          )}
        >
          <PluginFeedbackProviders>
            {currentCollection ? (
              children
            ) : isPluginRoute ? (
              <div className="@container mx-auto flex min-h-0 w-full max-w-[160rem] flex-1 flex-col px-4 py-5 pb-[var(--host-fab-safe-area,5rem)] sm:px-6 2xl:px-8">
                {children}
              </div>
            ) : (
              <div className="mx-auto w-full max-w-[160rem] px-4 py-6 pb-[var(--host-fab-safe-area,5rem)] sm:px-6 2xl:px-10">
                {children}
              </div>
            )}
          </PluginFeedbackProviders>
        </main>
      </SidebarInset>
      <CommandPalette
        open={commandOpen}
        onOpenChange={setCommandOpen}
        collections={collections}
        folders={folders}
        pluginPages={pluginNav.all}
        badges={badges}
        user={user}
        settingsSections={settingsSections}
      />
      <PluginToastEventBridge />
      {user && <AssistantWidget key={user.id} />}
    </SidebarProvider>
  );
}

function AdminShellContent({
  children,
  collections: sourceCollections,
  folders,
  user,
  noAccess = false,
  defaultOpen,
  workspaces,
  settingsSections,
}: {
  children: React.ReactNode;
  collections: NavCollection[];
  folders: CollectionFolder[];
  user: SessionUser | null;
  noAccess?: boolean;
  settingsSections: SettingsSection[];
  defaultOpen: boolean;
  workspaces: WorkspaceSnapshot;
}) {
  const copy = useUiCopy();
  const collections = useLocalizedNavigation(sourceCollections);
  const pathname = usePathname();

  if (noAccess) {
    if (pathname === "/settings") {
      return (
        <main className="min-h-dvh px-4 py-6 sm:px-8">
          <div className="mx-auto mb-8 flex max-w-5xl items-center justify-between">
            <Button
              asChild
              variant="ghost"
            >
              <Link href="/">{copy("← На главную")}</Link>
            </Button>
            <LogoutButton />
          </div>
          <AccountTheme key={user?.id}>{children}</AccountTheme>
        </main>
      );
    }

    return <NoAccessLayout />;
  }

  return (
    <WorkspaceProvider
      key={user?.id}
      initial={workspaces}
    >
      <AccountTheme key={user?.id}>
        <TooltipProvider>
          <AssistantContextProvider collections={collections}>
            <AssistantHostProvider>
              <AdminShellWorkspace
                collections={collections}
                folders={folders}
                user={user}
                defaultOpen={defaultOpen}
                settingsSections={settingsSections}
              >
                {children}
              </AdminShellWorkspace>
            </AssistantHostProvider>
          </AssistantContextProvider>
        </TooltipProvider>
      </AccountTheme>
    </WorkspaceProvider>
  );
}

export function AdminShell({
  plugins,
  pluginsLoaded = true,
  navigationSettings,
  ...props
}: Parameters<typeof AdminShellContent>[0] & {
  plugins: readonly string[];
  pluginsLoaded?: boolean;
  navigationSettings?: NavigationSettings;
}) {
  return (
    <PluginRegistryProvider
      enabled={plugins}
      pluginsLoaded={pluginsLoaded}
    >
      <NavigationSettingsProvider initial={navigationSettings}>
        <FileLibraryAccess.Provider
          value={Boolean(
            props.user?.superuser || props.settingsSections.includes("files"),
          )}
        >
          <AdminShellContent {...props} />
        </FileLibraryAccess.Provider>
      </NavigationSettingsProvider>
    </PluginRegistryProvider>
  );
}
