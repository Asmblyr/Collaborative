"use client";
import { useEffect, useState } from "react";
import {
  Bell,
  BellOff,
  CheckCircle2,
  EyeOff,
  Loader2,
  Send,
  Smartphone,
  Trash2,
} from "lucide-react";
import {
  notificationCategories,
  type NotificationCategory,
  type NotificationPreferences,
  type PushSubscriptionSummary,
} from "@asmblyr-collaborative/contracts";
import { Badge } from "@asmblyr-collaborative/kit/ui/badge";
import { Button } from "@asmblyr-collaborative/kit/ui/button";
import { Switch } from "@asmblyr-collaborative/kit/ui/switch";
import { useTranslations } from "@asmblyr-collaborative/kit/ui/i18n";
import { asmblyr } from "@/lib/asmblyr";
import { useUiCopy } from "@/lib/ui-copy";
import {
  browserNotificationPermission,
  getCurrentPushSubscription,
  isBrowserNotificationSupported,
  isWebPushSupported,
  subscribeCurrentDevicePush,
  unsubscribeCurrentDevicePush,
} from "@/lib/web-push";
import { categoryMeta } from "@/components/notifications/notification-meta";

const CURRENT_PUSH_ID_KEY = "asmblyr:push-subscription-id";

function readStoredPushId(): string | null {
  try {
    return window.localStorage.getItem(CURRENT_PUSH_ID_KEY);
  } catch {
    return null;
  }
}

function writeStoredPushId(id: string | null): void {
  try {
    if (id) {
      window.localStorage.setItem(CURRENT_PUSH_ID_KEY, id);
    } else {
      window.localStorage.removeItem(CURRENT_PUSH_ID_KEY);
    }
  } catch {
    // Ignore storage restrictions in private browsing modes.
  }
}

export function NotificationSettingsPanel() {
  const copy = useUiCopy();
  const { locale } = useTranslations();
  const [preferences, setPreferences] =
    useState<NotificationPreferences | null>(null);
  const [subscriptions, setSubscriptions] = useState<PushSubscriptionSummary[]>(
    [],
  );
  const [vapidPublicKey, setVapidPublicKey] = useState<string>("");
  const [currentEndpoint, setCurrentEndpoint] = useState<string | null>(null);
  const [permission, setPermission] = useState<
    NotificationPermission | "unsupported"
  >("unsupported");
  const [webPushAvailable, setWebPushAvailable] = useState(false);
  const [browserAlertAvailable, setBrowserAlertAvailable] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const date = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

  useEffect(() => {
    let active = true;
    const supportedPush = isWebPushSupported();
    const supportedAlerts = isBrowserNotificationSupported();
    const currentPermission = browserNotificationPermission();
    void Promise.all([
      asmblyr.notifications.getPreferences(),
      asmblyr.notifications.listPushSubscriptions(),
      asmblyr.notifications.pushConfig(),
      getCurrentPushSubscription(),
    ])
      .then(([prefs, subs, config, localSub]) => {
        if (!active) return;
        setWebPushAvailable(supportedPush);
        setBrowserAlertAvailable(supportedAlerts);
        setPermission(currentPermission);
        setPreferences(prefs);
        setSubscriptions(subs.data);
        setVapidPublicKey(config.vapidPublicKey);
        setCurrentEndpoint(localSub?.endpoint ?? null);
        setErrorMessage(null);
      })
      .catch(() => {
        if (!active) return;
        setWebPushAvailable(supportedPush);
        setBrowserAlertAvailable(supportedAlerts);
        setPermission(currentPermission);
        setErrorMessage(copy("Не удалось загрузить настройки уведомлений"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [copy]);

  async function patchPreferences(
    patch: Parameters<typeof asmblyr.notifications.updatePreferences>[0],
  ) {
    if (!preferences || saving) return;
    setSaving(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const updated = await asmblyr.notifications.updatePreferences(patch);
      setPreferences(updated);
    } catch {
      setErrorMessage(copy("Не удалось сохранить настройки уведомлений"));
    } finally {
      setSaving(false);
    }
  }

  async function toggleCategory(
    category: NotificationCategory,
    enabled: boolean,
  ) {
    await patchPreferences({ categories: { [category]: enabled } });
  }

  async function enableDevicePush() {
    if (!vapidPublicKey || saving) return;
    setSaving(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const payload = await subscribeCurrentDevicePush(vapidPublicKey);
      const created = await asmblyr.notifications.subscribePush(payload);
      writeStoredPushId(created.data.id);
      setCurrentEndpoint(payload.endpoint);
      setPermission(browserNotificationPermission());
      const subs = await asmblyr.notifications.listPushSubscriptions();
      setSubscriptions(subs.data);
      setStatusMessage(
        copy("Браузерные push-уведомления включены на этом устройстве"),
      );
    } catch (reason) {
      setPermission(browserNotificationPermission());
      setErrorMessage(
        reason instanceof Error && reason.message
          ? reason.message
          : copy("Не удалось подключить push-уведомления"),
      );
    } finally {
      setSaving(false);
    }
  }

  async function disableDevicePush() {
    if (saving) return;
    setSaving(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const removedEndpoint = await unsubscribeCurrentDevicePush();
      const storedId = readStoredPushId();
      writeStoredPushId(null);
      setCurrentEndpoint(null);
      const exactMatch = storedId
        ? subscriptions.find((sub) => sub.id === storedId)
        : undefined;
      const originMatch =
        !exactMatch && removedEndpoint
          ? subscriptions.find(
              (sub) => sub.endpointOrigin === new URL(removedEndpoint).origin,
            )
          : undefined;
      const target = exactMatch ?? originMatch;
      if (target) {
        await asmblyr.notifications.unsubscribePush(target.id);
      }
      const subs = await asmblyr.notifications.listPushSubscriptions();
      setSubscriptions(subs.data);
      setStatusMessage(copy("Push-уведомления отключены на этом устройстве"));
    } catch {
      setErrorMessage(copy("Не удалось отключить push-уведомления"));
    } finally {
      setSaving(false);
    }
  }

  async function removeSubscription(id: string) {
    if (saving) return;
    setSaving(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await asmblyr.notifications.unsubscribePush(id);
      if (readStoredPushId() === id) {
        await unsubscribeCurrentDevicePush().catch(() => null);
        writeStoredPushId(null);
        setCurrentEndpoint(null);
      }
      const subs = await asmblyr.notifications.listPushSubscriptions();
      setSubscriptions(subs.data);
    } catch {
      setErrorMessage(copy("Не удалось удалить устройство"));
    } finally {
      setSaving(false);
    }
  }

  async function requestBrowserAlertPermission() {
    if (!isBrowserNotificationSupported()) return;
    const next = await Notification.requestPermission();
    setPermission(next);
  }

  async function sendTestPush() {
    if (testing || !subscriptions.length) return;
    setTesting(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const result = await asmblyr.notifications.testPush();
      const subs = await asmblyr.notifications.listPushSubscriptions();
      setSubscriptions(subs.data);
      if (result.sent > 0) {
        setStatusMessage(copy("Тестовый push отправлен"));
      } else {
        setErrorMessage(copy("Не удалось доставить тестовый push"));
      }
    } catch {
      setErrorMessage(copy("Не удалось доставить тестовый push"));
    } finally {
      setTesting(false);
    }
  }

  if (loading) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        {copy("Загрузка настроек уведомлений…")}
      </p>
    );
  }

  const deviceConnected = Boolean(currentEndpoint);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="mb-1 font-semibold">{copy("Каналы уведомлений")}</h2>
        <p className="text-sm text-muted-foreground">
          {copy(
            "Настройте браузерные push-уведомления, приватность текста и категории событий.",
          )}
        </p>
      </div>

      {statusMessage && (
        <p
          role="status"
          className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300"
        >
          <CheckCircle2 className="size-4 shrink-0" />
          {statusMessage}
        </p>
      )}

      {errorMessage && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive"
        >
          {errorMessage}
        </p>
      )}

      <section className="space-y-4 rounded-xl border p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Bell className="size-4 text-primary" />
              <h3 className="text-sm font-semibold">
                {copy("Push-уведомления браузера (Web Push)")}
              </h3>
              <Badge variant={deviceConnected ? "default" : "secondary"}>
                {deviceConnected
                  ? copy("Включено на этом устройстве")
                  : permission === "denied"
                    ? copy("Заблокировано в браузере")
                    : !webPushAvailable
                      ? copy("Требуется HTTPS")
                      : copy("Не подключено")}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              {copy(
                "Доставляет уведомления через Service Worker даже при закрытой вкладке Collaborative.",
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {deviceConnected ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={saving}
                onClick={() => void disableDevicePush()}
              >
                <BellOff className="size-3.5" />
                {copy("Отключить на этом устройстве")}
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                disabled={
                  saving || !webPushAvailable || permission === "denied"
                }
                onClick={() => void enableDevicePush()}
              >
                {saving && <Loader2 className="size-3.5 animate-spin" />}
                <Bell className="size-3.5" />
                {copy("Включить на этом устройстве")}
              </Button>
            )}

            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={testing || !subscriptions.length}
              onClick={() => void sendTestPush()}
            >
              {testing ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Send className="size-3.5" />
              )}
              {copy("Проверить push")}
            </Button>
          </div>
        </div>

        {subscriptions.length > 0 && (
          <div className="space-y-2 border-t pt-3">
            <p className="text-xs font-medium text-muted-foreground">
              {copy("Подключённые устройства")} ({subscriptions.length})
            </p>
            <ul className="space-y-1.5">
              {subscriptions.map((sub) => (
                <li
                  key={sub.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 px-3 py-2 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Smartphone className="size-4 shrink-0 text-muted-foreground" />
                    <div className="min-w-0">
                      <p className="truncate font-medium">
                        {sub.deviceLabel || copy("Браузер")}
                      </p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {sub.endpointOrigin}
                        {sub.lastUsedAt
                          ? ` · ${date.format(new Date(sub.lastUsedAt))}`
                          : ""}
                      </p>
                      {sub.lastError && (
                        <p className="truncate text-[11px] text-destructive">
                          {sub.lastError}
                        </p>
                      )}
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-7 text-muted-foreground hover:text-destructive"
                    disabled={saving}
                    aria-label={copy("Удалить устройство")}
                    onClick={() => void removeSubscription(sub.id)}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {preferences && (
        <>
          <section className="space-y-4 rounded-xl border p-4">
            <h3 className="text-sm font-semibold">
              {copy("Доставка и приватность")}
            </h3>

            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium">
                  {copy("Отправлять Web Push на подключённые устройства")}
                </p>
                <p className="text-xs text-muted-foreground">
                  {copy("Общий выключатель push-доставки для вашего аккаунта.")}
                </p>
              </div>
              <Switch
                checked={preferences.webPushEnabled}
                disabled={saving}
                onCheckedChange={(checked) =>
                  void patchPreferences({ webPushEnabled: checked })
                }
              />
            </div>

            <div className="flex items-center justify-between gap-4 border-t pt-3">
              <div>
                <p className="text-sm font-medium">
                  {copy("Системные уведомления фоновой вкладки")}
                </p>
                <p className="text-xs text-muted-foreground">
                  {copy(
                    "Резервный режим через Notification API, если Web Push не подключён на этом устройстве.",
                  )}
                </p>
                {browserAlertAvailable && permission === "default" && (
                  <Button
                    type="button"
                    size="sm"
                    variant="link"
                    className="h-auto px-0 pt-1 text-xs"
                    onClick={() => void requestBrowserAlertPermission()}
                  >
                    {copy("Разрешить уведомления в браузере")}
                  </Button>
                )}
              </div>
              <Switch
                checked={preferences.browserAlertsEnabled}
                disabled={saving}
                onCheckedChange={(checked) =>
                  void patchPreferences({ browserAlertsEnabled: checked })
                }
              />
            </div>

            <div className="flex items-center justify-between gap-4 border-t pt-3">
              <div className="flex items-start gap-2.5">
                <EyeOff className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <div>
                  <p className="text-sm font-medium">
                    {copy("Скрывать текст в системных push-уведомлениях")}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {copy(
                      "Показывать только «Новое уведомление» без цитат, имён и содержания записей.",
                    )}
                  </p>
                </div>
              </div>
              <Switch
                checked={preferences.hidePreview}
                disabled={saving}
                onCheckedChange={(checked) =>
                  void patchPreferences({ hidePreview: checked })
                }
              />
            </div>
          </section>

          <section className="space-y-3 rounded-xl border p-4">
            <div>
              <h3 className="text-sm font-semibold">
                {copy("Категории для push-доставки")}
              </h3>
              <p className="text-xs text-muted-foreground">
                {copy(
                  "Выберите, какие типы событий должны приходить системным пушем.",
                )}
              </p>
            </div>
            <div className="divide-y">
              {notificationCategories.map((category) => {
                const meta = categoryMeta(category);
                const Icon = meta.icon;
                return (
                  <div
                    key={category}
                    className="flex items-center justify-between gap-4 py-2.5 first:pt-1 last:pb-0"
                  >
                    <div className="flex items-center gap-2.5">
                      <Icon className="size-4 text-muted-foreground" />
                      <span className="text-sm">{copy(meta.label)}</span>
                    </div>
                    <Switch
                      checked={preferences.categories[category] !== false}
                      disabled={saving}
                      onCheckedChange={(checked) =>
                        void toggleCategory(category, checked)
                      }
                    />
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
