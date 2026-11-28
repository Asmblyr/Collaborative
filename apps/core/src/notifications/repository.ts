import type { Knex } from "knex";
import type {
  AdaptiveCard,
  NotificationCategory,
} from "@asmblyr-collaborative/contracts";
import type { NotificationActionBinding } from "@asmblyr-collaborative/kit";
import { publishRealtime, realtimeEvent } from "../realtime/publish.js";

export const inboxTable = "asmblyr_notifications";
export const subscriptionsTable = "asmblyr_notification_subscriptions";
export const CORE_NOTIFICATION_SOURCE = "core";
export const INBOX_LIMIT = 200;

export interface InboxRow {
  id: string;
  user_id: string;
  source: string;
  event_id: string;
  category: NotificationCategory;
  title: string | null;
  panel_id: string | null;
  target_id: string | null;
  collection: string;
  collection_display_name: string | null;
  item: string;
  actor_id: string | null;
  actor_name: string | null;
  preview: string;
  card: AdaptiveCard | null;
  action_bindings: Record<string, NotificationActionBinding> | null;
  created_at: Date;
  read_at: Date | null;
}

export function inboxRows(db: Knex, userId: string) {
  return db<InboxRow>(`${inboxTable} as n`)
    .join("asmblyr_collections as c", "c.id", "n.collection_id")
    .where("n.user_id", userId)
    .select(
      "n.*",
      "c.name as collection",
      "c.display_name as collection_display_name",
    )
    .orderBy("n.created_at", "desc")
    .orderBy("n.id", "desc")
    .limit(INBOX_LIMIT);
}

export async function trimInbox(db: Knex, userId: string): Promise<void> {
  const older = db(inboxTable)
    .where({ user_id: userId })
    .select("id")
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .offset(INBOX_LIMIT);
  await db(inboxTable).whereIn("id", older).delete();
}

export async function notifyUserInbox(
  db: Knex | Knex.Transaction,
  userId: string,
  reason: "created" | "updated" | "removed" | "read" | "read_all",
  notificationId?: string,
): Promise<void> {
  await publishRealtime(
    db,
    realtimeEvent("notifications.changed", null, {
      userId,
      reason,
      ...(notificationId ? { notificationId } : {}),
    }),
  );
}

export async function clearRecordNotifications(
  db: Knex,
  collectionId: string,
  item: string,
): Promise<void> {
  const target = { collection_id: collectionId, item };
  const removed = await db(inboxTable)
    .where(target)
    .delete()
    .returning<{ user_id: string }[]>("user_id");
  await db(subscriptionsTable).where(target).delete();
  const affectedUsers = new Set(removed.map((row) => row.user_id));
  for (const userId of affectedUsers) {
    await notifyUserInbox(db, userId, "removed");
  }
}
