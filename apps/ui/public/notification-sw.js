/* Service Worker for Asmblyr Collaborative Web Push notifications. */

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

function safeTargetUrl(raw) {
  if (typeof raw === "string" && raw.startsWith("/") && !raw.startsWith("//")) {
    return raw;
  }
  return "/notifications";
}

self.addEventListener("push", (event) => {
  let payload = {
    title: "Новое уведомление",
    body: "Откройте Collaborative, чтобы посмотреть подробности",
    url: "/notifications",
    tag: "asmblyr-notification",
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === "object") {
        payload = {
          title:
            typeof parsed.title === "string" && parsed.title.trim()
              ? parsed.title.trim()
              : payload.title,
          body:
            typeof parsed.body === "string" && parsed.body.trim()
              ? parsed.body.trim()
              : payload.body,
          url: safeTargetUrl(parsed.url),
          tag:
            typeof parsed.tag === "string" && parsed.tag.trim()
              ? parsed.tag.trim()
              : payload.tag,
        };
      }
    } catch {
      const text = event.data.text();
      if (text && text.trim()) {
        payload.body = text.trim().slice(0, 240);
      }
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/icon.svg",
      badge: "/icon.svg",
      tag: payload.tag,
      data: { url: payload.url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetPath = safeTargetUrl(event.notification?.data?.url);
  const fullUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clients) => {
        for (const client of clients) {
          if (client.url.startsWith(self.location.origin)) {
            return client
              .focus()
              .then((focused) =>
                focused && "navigate" in focused
                  ? focused.navigate(fullUrl)
                  : focused,
              );
          }
        }
        return self.clients.openWindow(fullUrl);
      }),
  );
});
