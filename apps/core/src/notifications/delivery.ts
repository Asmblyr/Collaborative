import type { Knex } from "knex";
import type { NotificationCategory } from "@asmblyr-collaborative/contracts";
import type {
  RecordNotificationInput,
  RecordNotificationUpdate,
} from "@asmblyr-collaborative/kit";
import type { Access } from "../permissions/access.js";
import { pluginActor } from "../plugins/actor.js";
import {
  canReadNotification,
  notificationTarget,
  recipientAccess,
} from "./access.js";
import {
  CORE_NOTIFICATION_SOURCE,
  inboxTable,
  notifyUserInbox,
  subscriptionsTable,
  trimInbox,
} from "./repository.js";
import {
  validateNotificationInput,
  validateNotificationUpdate,
} from "./validation.js";
import { enqueueNotificationDeliveries } from "./channels/outbox.js";

export async function publishRecordNotification(
  db: Knex,
  access: Access,
  source: string,
  input: RecordNotificationInput,
): Promise<void> {
  const validated = validateNotificationInput(input, source);
  // Nesting in withRecord or HookContext uses a savepoint, keeping data and inbox writes atomic.
  await db.transaction(async (transaction) => {
    const target = await notificationTarget(transaction, access, {
      collection: validated.collection,
      item: validated.item,
    });
    if (
      source !== CORE_NOTIFICATION_SOURCE &&
      access.principal.kind === "user" &&
      validated.audience !== "mentions"
    ) {
      await transaction(subscriptionsTable)
        .insert({
          ...target,
          source,
          user_id: access.principal.id,
          enabled: true,
        })
        .onConflict(["user_id", "source", "collection_id", "item"])
        .ignore();
    }

    const recipientCategories = new Map<string, NotificationCategory>();
    const includeSubscribers =
      validated.audience === "subscribers" ||
      validated.audience === "subscribers_and_mentions";
    const includeMentions =
      validated.audience === "mentions" ||
      validated.audience === "subscribers_and_mentions";

    if (includeSubscribers) {
      const subscribers = await transaction(subscriptionsTable)
        .where({ ...target, source, enabled: true })
        .whereNot("user_id", access.principal.id)
        .pluck<string[]>("user_id");
      const defaultCategory: NotificationCategory =
        validated.category ?? "comment";
      for (const userId of subscribers) {
        recipientCategories.set(userId.toLowerCase(), defaultCategory);
      }
    }

    if (includeMentions && validated.mentionUserIds.length) {
      const actorIdLower = access.principal.id.toLowerCase();
      const mentionCategory: NotificationCategory =
        validated.category ?? "mention";
      for (const userId of validated.mentionUserIds) {
        if (userId !== actorIdLower) {
          // Mention takes precedence when a user is both subscribed and mentioned.
          recipientCategories.set(userId, mentionCategory);
        }
      }
    }

    const candidateIds = [...recipientCategories.keys()].sort((a, b) =>
      a.localeCompare(b),
    );
    if (!candidateIds.length) {
      return;
    }

    const activeUsers = await transaction("asmblyr_users")
      .whereIn("id", candidateIds)
      .where({ status: "active" })
      .orderBy("id")
      .pluck<string[]>("id");
    if (!activeUsers.length) {
      return;
    }

    const actor = await pluginActor(transaction, access.principal);
    const actorId =
      access.principal.kind === "user" ? access.principal.id : null;
    const cardJson = validated.card ? JSON.stringify(validated.card) : null;
    const bindingsJson = validated.actionBindings
      ? JSON.stringify(validated.actionBindings)
      : null;

    for (const userId of activeUsers) {
      // Serialize deliveries per inbox, including retention and duplicate events.
      await transaction("asmblyr_users")
        .where({ id: userId })
        .forNoKeyUpdate()
        .first("id");
      const recipient = await recipientAccess(transaction, userId);
      if (
        !recipient ||
        !(await canReadNotification(transaction, recipient, {
          collection: validated.collection,
          item: validated.item,
        }))
      ) {
        continue;
      }
      const category =
        recipientCategories.get(userId.toLowerCase()) ?? "comment";
      const inserted = await transaction(inboxTable)
        .insert({
          ...target,
          user_id: userId,
          source,
          event_id: validated.eventId,
          category,
          title: validated.title,
          panel_id: validated.panelId,
          target_id: validated.targetId,
          actor_id: actorId,
          actor_name: actor.displayName?.slice(0, 128) ?? null,
          preview: validated.preview,
          card: cardJson,
          action_bindings: bindingsJson,
        })
        .onConflict(["user_id", "source", "event_id"])
        .ignore()
        .returning<{ id: string }[]>("id");
      if (inserted.length) {
        await trimInbox(transaction, userId);
        await enqueueNotificationDeliveries(
          transaction,
          inserted[0].id,
          userId,
          category,
        );
        await notifyUserInbox(transaction, userId, "created", inserted[0].id);
      }
    }
  });
}

export async function updateSourceNotification(
  db: Knex,
  source: string,
  eventId: string,
  previewOrPatch: string | RecordNotificationUpdate,
): Promise<void> {
  const patch = validateNotificationUpdate(previewOrPatch, source);
  const columns: Record<string, unknown> = {};
  if (patch.preview !== undefined) {
    columns.preview = patch.preview;
  }
  if (patch.title !== undefined) {
    columns.title = patch.title;
  }
  if (patch.card !== undefined) {
    columns.card = patch.card ? JSON.stringify(patch.card) : null;
    columns.action_bindings = patch.actionBindings
      ? JSON.stringify(patch.actionBindings)
      : null;
  }
  const updated = await db(inboxTable)
    .where({ source, event_id: eventId })
    .update(columns)
    .returning<{ id: string; user_id: string }[]>(["id", "user_id"]);
  for (const row of updated) {
    await notifyUserInbox(db, row.user_id, "updated", row.id);
  }
}

export async function removeSourceNotification(
  db: Knex,
  source: string,
  eventId: string,
): Promise<void> {
  // Source-bound cleanup only, never cross-plugin inbox access.
  const removed = await db(inboxTable)
    .where({ source, event_id: eventId })
    .delete()
    .returning<{ id: string; user_id: string }[]>(["id", "user_id"]);
  for (const row of removed) {
    await notifyUserInbox(db, row.user_id, "removed", row.id);
  }
}
