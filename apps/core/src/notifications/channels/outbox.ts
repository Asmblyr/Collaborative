import type { Knex } from "knex";
import type { NotificationCategory } from "@asmblyr-collaborative/contracts";
import {
  getNotificationPreferences,
  isCategoryEnabled,
} from "./preferences.js";
import { pushSubscriptionsTable } from "./push-subscriptions.js";

export const deliveriesTable = "asmblyr_notification_deliveries";

/**
 * Enqueues channel deliveries inside the same PostgreSQL transaction as the
 * notification insert so rollbacks never leak external pushes.
 */
export async function enqueueNotificationDeliveries(
  transaction: Knex.Transaction,
  notificationId: string,
  userId: string,
  category: NotificationCategory,
): Promise<void> {
  const preferences = await getNotificationPreferences(transaction, userId);
  if (
    !preferences.webPushEnabled ||
    !isCategoryEnabled(preferences, category)
  ) {
    return;
  }

  const subscriptionIds = await transaction(pushSubscriptionsTable)
    .where({ user_id: userId })
    .pluck<string[]>("id");

  if (!subscriptionIds.length) {
    return;
  }

  await transaction(deliveriesTable).insert(
    subscriptionIds.map((subscriptionId) => ({
      notification_id: notificationId,
      user_id: userId,
      channel: "web_push",
      target_id: subscriptionId,
      status: "pending",
    })),
  );
}
