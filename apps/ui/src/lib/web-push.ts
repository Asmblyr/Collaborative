"use client";
import type {
  NotificationItem,
  PushSubscriptionInput,
} from "@asmblyr-collaborative/contracts";

const SW_PATH = "/notification-sw.js";

export function isBrowserNotificationSupported(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

export function isWebPushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    window.isSecureContext &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export function browserNotificationPermission():
  | NotificationPermission
  | "unsupported" {
  if (!isBrowserNotificationSupported()) {
    return "unsupported";
  }
  return Notification.permission;
}

export function urlBase64ToUint8Array(
  base64Url: string,
): Uint8Array<ArrayBuffer> {
  const padded = base64Url.padEnd(Math.ceil(base64Url.length / 4) * 4, "=");
  const base64 = padded.replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i += 1) {
    bytes[i] = raw.charCodeAt(i);
  }
  return bytes;
}

function bufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window
    .btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

export function guessDeviceLabel(): string {
  if (typeof navigator === "undefined") {
    return "Browser";
  }
  const ua = navigator.userAgent;
  const browser = ua.includes("Edg/")
    ? "Edge"
    : ua.includes("Firefox/")
      ? "Firefox"
      : ua.includes("Chrome/")
        ? "Chrome"
        : ua.includes("Safari/")
          ? "Safari"
          : "Browser";
  const os = ua.includes("Mac OS")
    ? "macOS"
    : ua.includes("Windows")
      ? "Windows"
      : ua.includes("Android")
        ? "Android"
        : ua.includes("iPhone") || ua.includes("iPad")
          ? "iOS"
          : ua.includes("Linux")
            ? "Linux"
            : "";
  return os ? `${browser} · ${os}` : browser;
}

export async function getCurrentPushSubscription(): Promise<PushSubscription | null> {
  if (!isWebPushSupported()) {
    return null;
  }
  try {
    const registration = await navigator.serviceWorker.getRegistration("/");
    if (!registration) {
      return null;
    }
    return registration.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function subscribeCurrentDevicePush(
  vapidPublicKey: string,
): Promise<PushSubscriptionInput> {
  if (!isWebPushSupported()) {
    throw new Error(
      "Web Push недоступен в этом браузере или требуется защищённое соединение (HTTPS)",
    );
  }
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new Error("Разрешение на показ уведомлений в браузере не выдано");
  }

  const registration = await navigator.serviceWorker.register(SW_PATH, {
    scope: "/",
  });
  await navigator.serviceWorker.ready;

  const expectedKey = urlBase64ToUint8Array(vapidPublicKey);
  let subscription = await registration.pushManager.getSubscription();
  if (subscription?.options?.applicationServerKey) {
    const existingKey = bufferToBase64Url(
      subscription.options.applicationServerKey,
    );
    if (existingKey !== vapidPublicKey) {
      await subscription.unsubscribe();
      subscription = null;
    }
  }
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: expectedKey,
    });
  }

  const p256dh = subscription.getKey("p256dh");
  const auth = subscription.getKey("auth");
  if (!p256dh || !auth) {
    throw new Error("Браузер не предоставил ключи шифрования push-подписки");
  }

  return {
    endpoint: subscription.endpoint,
    keys: {
      p256dh: bufferToBase64Url(p256dh),
      auth: bufferToBase64Url(auth),
    },
    deviceLabel: guessDeviceLabel(),
  };
}

export async function unsubscribeCurrentDevicePush(): Promise<string | null> {
  const existing = await getCurrentPushSubscription();
  if (!existing) {
    return null;
  }
  const endpoint = existing.endpoint;
  await existing.unsubscribe();
  return endpoint;
}

/** Graceful Notification API fallback when tab is hidden and Web Push is not active on this device. */
export function showBackgroundBrowserNotification(
  item: NotificationItem,
  hidePreview: boolean,
  onClick: () => void,
): void {
  if (
    !isBrowserNotificationSupported() ||
    Notification.permission !== "granted" ||
    document.visibilityState === "visible"
  ) {
    return;
  }
  const title = hidePreview
    ? "Новое уведомление"
    : item.title ||
      (item.actorName
        ? `${item.actorName} · ${item.collectionDisplayName || item.collection}`
        : item.collectionDisplayName || item.collection);
  const body = hidePreview
    ? "Откройте Collaborative, чтобы посмотреть подробности"
    : item.preview;

  try {
    const notice = new Notification(title, {
      body,
      icon: "/icon.svg",
      tag: `asmblyr-${item.id}`,
    });
    notice.onclick = () => {
      window.focus();
      notice.close();
      onClick();
    };
  } catch {
    // Some mobile browsers require ServiceWorkerRegistration.showNotification instead of new Notification().
  }
}
