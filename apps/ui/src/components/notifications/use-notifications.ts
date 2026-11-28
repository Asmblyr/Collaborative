"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type {
  NotificationCategory,
  NotificationItem,
  NotificationResult,
} from "@asmblyr-collaborative/contracts";
import { asmblyr } from "@/lib/asmblyr";
import {
  subscribeNotificationEvents,
  type NotificationRealtimeSignal,
} from "@/lib/realtime-scope";
import {
  getCurrentPushSubscription,
  isBrowserNotificationSupported,
  showBackgroundBrowserNotification,
} from "@/lib/web-push";
import { notificationHref } from "./location";

export interface NotificationFilters {
  unreadOnly?: boolean;
  category?: NotificationCategory;
  source?: string;
  enableBackgroundFallback?: boolean;
}

export type ExecuteActionOutcome =
  | { ok: true; message?: string; notification: NotificationItem | null }
  | { ok: false; error: string };

export function useNotifications(filters: NotificationFilters = {}) {
  const {
    unreadOnly = false,
    category,
    source,
    enableBackgroundFallback = false,
  } = filters;
  const [result, setResult] = useState<NotificationResult | null>(null);
  const [error, setError] = useState(false);
  const [pending, setPending] = useState(false);
  const [limit, setLimit] = useState(50);
  const controller = useRef<AbortController | null>(null);
  const disposed = useRef(false);
  const mutating = useRef(false);
  const debounceTimer = useRef<number | null>(null);

  const refresh = useCallback(async () => {
    if (
      document.visibilityState !== "visible" ||
      disposed.current ||
      mutating.current
    ) {
      return;
    }
    controller.current?.abort();
    const next = new AbortController();
    controller.current = next;
    try {
      const response = await asmblyr.notifications.list(
        { limit, unreadOnly, category, source },
        {
          signal: next.signal,
          timeoutMs: 8000,
        },
      );
      if (!next.signal.aborted && !disposed.current) {
        setResult(response);
        setError(false);
      }
    } catch {
      if (!next.signal.aborted && !disposed.current) {
        setError(true);
      }
    }
  }, [limit, unreadOnly, category, source]);

  useEffect(() => {
    disposed.current = false;
    const handleBackgroundAlert = async (
      signal: NotificationRealtimeSignal,
    ) => {
      if (
        !enableBackgroundFallback ||
        signal.reason !== "created" ||
        document.visibilityState === "visible" ||
        !isBrowserNotificationSupported() ||
        Notification.permission !== "granted"
      ) {
        return;
      }
      try {
        const existingSwPush = await getCurrentPushSubscription();
        if (existingSwPush) {
          // Service Worker Web Push already delivers OS alerts for this device.
          return;
        }
        const [prefs, latest] = await Promise.all([
          asmblyr.notifications.getPreferences(),
          asmblyr.notifications.list({ limit: 5, unreadOnly: true }),
        ]);
        if (!prefs.browserAlertsEnabled) {
          return;
        }
        const matched =
          (signal.notificationId
            ? latest.data.find((entry) => entry.id === signal.notificationId)
            : latest.data[0]) ?? latest.data[0];
        if (!matched || prefs.categories[matched.category] === false) {
          return;
        }
        showBackgroundBrowserNotification(matched, prefs.hidePreview, () => {
          window.location.assign(notificationHref(matched));
        });
      } catch {
        // Best-effort background fallback; ignore transient network failures.
      }
    };
    const scheduleRefresh = (signal: NotificationRealtimeSignal) => {
      if (document.visibilityState !== "visible") {
        void handleBackgroundAlert(signal);
        return;
      }
      if (debounceTimer.current !== null) {
        window.clearTimeout(debounceTimer.current);
      }
      debounceTimer.current = window.setTimeout(() => {
        debounceTimer.current = null;
        void refresh();
      }, 150);
    };
    const initial = window.setTimeout(() => void refresh(), 0);
    const unsubscribeRealtime = subscribeNotificationEvents(scheduleRefresh);
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      disposed.current = true;
      controller.current?.abort();
      window.clearTimeout(initial);
      if (debounceTimer.current !== null) {
        window.clearTimeout(debounceTimer.current);
        debounceTimer.current = null;
      }
      unsubscribeRealtime();
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [refresh, enableBackgroundFallback]);

  async function read(id?: string): Promise<boolean> {
    if (mutating.current || (!id && !result)) {
      return false;
    }
    mutating.current = true;
    controller.current?.abort();
    setPending(true);
    try {
      if (id) {
        await asmblyr.notifications.read(id);
      } else {
        await asmblyr.notifications.readAll({
          before: result!.readBefore,
          ...(category ? { category } : {}),
          ...(source ? { source } : {}),
        });
      }
      return true;
    } catch {
      if (!disposed.current) {
        setError(true);
      }
      return false;
    } finally {
      mutating.current = false;
      if (!disposed.current) {
        setPending(false);
        void refresh();
      }
    }
  }

  async function executeAction(
    id: string,
    actionId: string,
    inputs?: Record<string, unknown>,
  ): Promise<ExecuteActionOutcome> {
    if (mutating.current) {
      return { ok: false, error: "Дождитесь завершения предыдущего действия" };
    }
    mutating.current = true;
    controller.current?.abort();
    setPending(true);
    try {
      const response = await asmblyr.notifications.executeAction(
        id,
        actionId,
        inputs,
      );
      if (!disposed.current && response.notification) {
        const updated = response.notification;
        setResult((current) =>
          current
            ? {
                ...current,
                data: current.data.map((entry) =>
                  entry.id === updated.id ? updated : entry,
                ),
              }
            : current,
        );
      }
      return {
        ok: true,
        message: response.message,
        notification: response.notification,
      };
    } catch (reason) {
      const message =
        reason instanceof Error && reason.message
          ? reason.message
          : "Не удалось выполнить действие";
      return { ok: false, error: message };
    } finally {
      mutating.current = false;
      if (!disposed.current) {
        setPending(false);
        void refresh();
      }
    }
  }

  return {
    result,
    error,
    pending,
    refresh,
    read,
    executeAction,
    showMore: () => setLimit((current) => Math.min(200, current + 50)),
  };
}
