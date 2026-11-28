"use client";

import { UserRound, ShieldCheck, Bell, Palette, AppWindow } from "lucide-react";
import { useEffect, useState } from "react";
import {
  pushShallowHistory,
  replaceShallowHistory,
  useBrowserSearchParams,
} from "@/lib/history-state";
import { settingsTab, settingsTabHref } from "@/lib/settings-location";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@asmblyr-collaborative/kit/ui/badge";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@asmblyr-collaborative/kit/ui/tabs";
import { PageHeader } from "@/components/layout/page-header";
import type { SessionUser } from "@/lib/session";
import { PasswordForm } from "./password-form";
import { ProfileForm } from "./profile-form";
import { SessionsPanel } from "./sessions-panel";
import { ConnectedAppsPanel } from "./connected-apps-panel";
import { McpConnectionsPanel } from "./mcp-connections-panel";
import { GoogleConnectionPanel } from "./google-connection-panel";
import { AppearanceSettings } from "./appearance-settings";
import { NotificationSettingsPanel } from "./notification-settings-panel";
import { useTranslations } from "@asmblyr-collaborative/kit/ui/i18n";
import { IdentitiesPanel } from "./identities-panel";
import { ssoMessage, type LoginProvider } from "@/lib/sso";
import { PasskeysPanel } from "./passkeys-panel";
import { InitialPasswordForm } from "./initial-password-form";
import { userDisplayName, userAvatarUrl } from "@/lib/user-profile";
import { ProfileDates } from "./profile-dates";
import { useUiCopy } from "@/lib/ui-copy";

export function SettingsWorkspace({
  user,
  providers = [],
  ssoStatus,
  connectionStatus,
}: {
  user: SessionUser;
  providers?: LoginProvider[];
  ssoStatus?: string;
  connectionStatus?: string;
}) {
  const copy = useUiCopy();
  const { t } = useTranslations();
  const params = useBrowserSearchParams();
  const requestedTab = params.get("tab");
  const tab = settingsTab(requestedTab);
  const [securityVisited, setSecurityVisited] = useState(tab === "security");
  if (tab === "security" && !securityVisited) {
    setSecurityVisited(true);
  }
  useEffect(() => {
    if (requestedTab !== tab) {
      replaceShallowHistory(settingsTabHref(window.location.href, tab));
    }
  }, [requestedTab, tab]);
  const name = userDisplayName(user);
  const message = ssoMessage(ssoStatus);
  return (
    <div className="mx-auto max-w-5xl space-y-7">
      <PageHeader
        title={t("settings.title")}
        description={t("settings.description")}
      />
      <div className="grid items-start gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
        <aside className="rounded-xl border bg-card p-6">
          <Avatar className="mb-4 size-14">
            {userAvatarUrl(user) && (
              <AvatarImage
                src={userAvatarUrl(user)}
                alt=""
                referrerPolicy="no-referrer"
              />
            )}
            <AvatarFallback className="bg-muted text-xl font-medium text-foreground ring-1 ring-inset ring-border">
              {name.slice(0, 1).toLocaleUpperCase()}
            </AvatarFallback>
          </Avatar>
          <h2 className="break-words font-semibold">{name}</h2>
          <p className="mt-1 break-all text-sm text-muted-foreground">
            {user.email}
          </p>
          <Badge
            variant="secondary"
            className="mt-4"
          >
            {t(user.superuser ? "settings.admin" : "settings.user")}
          </Badge>
          <ProfileDates user={user} />
        </aside>
        <Tabs
          value={tab}
          onValueChange={(value) => {
            const nextTab = settingsTab(value);
            if (nextTab === "security") {
              setSecurityVisited(true);
            }
            pushShallowHistory(settingsTabHref(window.location.href, nextTab));
          }}
          className="min-w-0 space-y-5"
        >
          <TabsList className="h-auto w-full justify-start overflow-x-auto">
            <TabsTrigger
              value="profile"
              className="gap-2"
            >
              <UserRound className="size-4" />
              {t("settings.profile")}
            </TabsTrigger>
            <TabsTrigger
              value="security"
              className="gap-2"
            >
              <ShieldCheck className="size-4" />
              {t("settings.security")}
            </TabsTrigger>
            <TabsTrigger
              value="notifications"
              className="gap-2"
            >
              <Bell className="size-4" />
              {copy("Уведомления")}
            </TabsTrigger>
            <TabsTrigger
              value="appearance"
              className="gap-2"
            >
              <Palette className="size-4" />
              {t("settings.appearance")}
            </TabsTrigger>
            <TabsTrigger
              value="applications"
              className="gap-2"
            >
              <AppWindow className="size-4" />
              {t("settings.apps")}
            </TabsTrigger>
          </TabsList>
          <TabsContent
            value="profile"
            forceMount
            className="rounded-xl border bg-card p-5 data-[state=inactive]:hidden sm:p-6"
          >
            <h2 className="mb-1 font-semibold">{t("settings.profile")}</h2>
            <p className="mb-6 text-sm text-muted-foreground">
              {t("settings.personalHint")}
            </p>
            <ProfileForm user={user} />
          </TabsContent>
          <TabsContent
            value="security"
            forceMount={securityVisited ? true : undefined}
            className="rounded-xl border bg-card p-5 data-[state=inactive]:hidden sm:p-6"
          >
            <h2 className="mb-1 font-semibold">{t("settings.password")}</h2>
            <p className="mb-6 text-sm text-muted-foreground">
              {t("settings.passwordHint")}
            </p>
            {message && (
              <p
                role="status"
                className="mb-5 rounded-lg bg-muted p-3 text-sm"
              >
                {copy(message)}
              </p>
            )}
            {user.hasPassword ? <PasswordForm /> : <InitialPasswordForm />}
            {securityVisited && (
              <>
                <PasskeysPanel />
                <IdentitiesPanel providers={providers} />
                <SessionsPanel />
              </>
            )}
          </TabsContent>
          <TabsContent
            value="notifications"
            className="rounded-xl border bg-card p-5 sm:p-6"
          >
            <NotificationSettingsPanel />
          </TabsContent>
          <TabsContent
            value="applications"
            className="rounded-xl border bg-card p-5 sm:p-6"
          >
            <McpConnectionsPanel />
            <div className="mt-6">
              <ConnectedAppsPanel />
            </div>
            <div className="mt-5">
              <GoogleConnectionPanel feedback={connectionStatus} />
            </div>
          </TabsContent>
          <TabsContent
            value="appearance"
            forceMount
            className="rounded-xl border bg-card p-5 data-[state=inactive]:hidden sm:p-6"
          >
            <h2 className="mb-1 font-semibold">{t("appearance.title")}</h2>
            <p className="mb-6 text-sm text-muted-foreground">
              {t("appearance.hint")}
            </p>
            <AppearanceSettings />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
