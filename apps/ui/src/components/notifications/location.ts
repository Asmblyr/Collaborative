import type { NotificationItem } from "@asmblyr-collaborative/contracts";
import { itemHref } from "@/lib/item-location";

export function notificationHref(
  item: NotificationItem,
  target: "record" | "panel" = "panel",
): string {
  const base = itemHref(item.collection, item.item);
  if (target === "record" || !item.panelId) {
    return base;
  }
  const query = new URLSearchParams({
    panel: `plugin:${item.source}:${item.panelId}`,
  });
  if (item.targetId) {
    query.set("target", item.targetId);
  }
  return `${base}?${query}`;
}
