import type { Knex } from "knex";
import { lookup } from "node:dns/promises";
import type { PushTestResult } from "@asmblyr-collaborative/contracts";
import { isBlockedIp } from "../../auth/sso/avatar-validation.js";
import { canReadNotification, recipientAccess } from "../access.js";
import { getNotificationPreferences } from "./preferences.js";
import {
  pushSubscriptionsTable,
  validatePushEndpointUrl,
  type PushSubscriptionRow,
} from "./push-subscriptions.js";
import type {
  DeliveryJobRow,
  DeliveryNotificationRecord,
  DeliveryOutcome,
  NotificationChannelAdapter,
  PushHttpTransport,
} from "./types.js";
import { resolveVapidConfig } from "./vapid.js";
import {
  createVapidAuthorizationHeader,
  encryptWebPushPayload,
} from "./web-push-crypto.js";

export interface WebPushPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
  notificationId?: string;
  category?: string;
}

export interface WebPushAdapterOptions {
  env?: NodeJS.ProcessEnv;
  browserOrigin?: string;
  transport?: PushHttpTransport;
  /** Skip DNS resolution checks only when using an injected offline test transport. */
  skipDnsCheck?: boolean;
}

async function assertPublicDns(hostname: string): Promise<void> {
  const records = await lookup(hostname, { all: true, verbatim: true });
  if (!records.length) {
    throw new Error("Push endpoint hostname could not be resolved");
  }
  for (const entry of records) {
    if (isBlockedIp(entry.address)) {
      throw new Error("Push endpoint resolves to a blocked IP address");
    }
  }
}

const defaultPushTransport: PushHttpTransport = async (request) => {
  const response = await fetch(request.url, {
    method: "POST",
    headers: request.headers,
    body: Buffer.from(request.body),
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  return { status: response.status, statusText: response.statusText };
};

function buildNotificationUrl(
  notification: DeliveryNotificationRecord,
): string {
  const encodedCollection = encodeURIComponent(notification.collection);
  const encodedItem = encodeURIComponent(notification.item);
  const base = `/items/${encodedCollection}/${encodedItem}`;
  if (!notification.panel_id) {
    return base;
  }
  const query = new URLSearchParams({
    panel: `plugin:${notification.source}:${notification.panel_id}`,
  });
  if (notification.target_id) {
    query.set("target", notification.target_id);
  }
  return `${base}?${query}`;
}

function buildPayload(
  notification: DeliveryNotificationRecord,
  hidePreview: boolean,
): WebPushPayload {
  const url = buildNotificationUrl(notification);
  if (hidePreview) {
    return {
      title: "Новое уведомление",
      body: "Откройте Collaborative, чтобы посмотреть подробности",
      url: "/notifications",
      tag: `asmblyr-${notification.id}`,
      notificationId: notification.id,
      category: notification.category,
    };
  }
  const title =
    notification.title ||
    (notification.actor_name
      ? `${notification.actor_name} · ${notification.collection_display_name || notification.collection}`
      : notification.collection_display_name || notification.collection);
  return {
    title: title.slice(0, 120),
    body: notification.preview.slice(0, 240),
    url,
    tag: `asmblyr-${notification.id}`,
    notificationId: notification.id,
    category: notification.category,
  };
}

export class WebPushChannelAdapter implements NotificationChannelAdapter {
  readonly channel = "web_push";
  private readonly transport: PushHttpTransport;
  private readonly env: NodeJS.ProcessEnv;
  private readonly browserOrigin?: string;
  private readonly skipDnsCheck: boolean;

  constructor(options: WebPushAdapterOptions = {}) {
    this.transport = options.transport ?? defaultPushTransport;
    this.env = options.env ?? process.env;
    this.browserOrigin = options.browserOrigin;
    this.skipDnsCheck = options.skipDnsCheck ?? Boolean(options.transport);
  }

  async deliver(
    db: Knex,
    job: DeliveryJobRow,
    notification: DeliveryNotificationRecord,
  ): Promise<DeliveryOutcome> {
    if (!job.target_id) {
      return { status: "failed", error: "Missing push subscription target" };
    }

    const subscription = await db<PushSubscriptionRow>(pushSubscriptionsTable)
      .where({ id: job.target_id, user_id: job.user_id })
      .first();
    if (!subscription) {
      return { status: "skipped" };
    }

    // Re-check recipient active status and record row-level ACL right before external delivery.
    const access = await recipientAccess(db, job.user_id);
    if (
      !access ||
      !(await canReadNotification(db, access, {
        collection: notification.collection,
        item: notification.item,
      }))
    ) {
      return { status: "skipped" };
    }

    const preferences = await getNotificationPreferences(db, job.user_id);
    if (
      !preferences.webPushEnabled ||
      preferences.categories[notification.category] === false
    ) {
      return { status: "skipped" };
    }

    const payload = buildPayload(notification, preferences.hidePreview);
    const urgency = ["mention", "assignment", "action"].includes(
      notification.category,
    )
      ? "high"
      : "normal";

    return this.sendEncrypted(db, subscription, payload, urgency);
  }

  async sendTest(
    db: Knex,
    userId: string,
    subscriptionId?: string,
  ): Promise<PushTestResult> {
    const query = db<PushSubscriptionRow>(pushSubscriptionsTable).where({
      user_id: userId,
    });
    if (subscriptionId) {
      query.where({ id: subscriptionId });
    }
    const subscriptions = await query;
    const preferences = await getNotificationPreferences(db, userId);

    const payload: WebPushPayload = {
      title: "Collaborative · Проверка уведомлений",
      body: preferences.hidePreview
        ? "Приватный режим включён — текст уведомлений скрыт"
        : "Браузерные push-уведомления работают на этом устройстве",
      url: "/notifications",
      tag: "asmblyr-test-push",
    };

    let sent = 0;
    let failed = 0;
    let removed = 0;

    for (const subscription of subscriptions) {
      const outcome = await this.sendEncrypted(
        db,
        subscription,
        payload,
        "high",
      );
      if (outcome.status === "sent") {
        sent += 1;
      } else {
        failed += 1;
        if (outcome.status === "failed" && outcome.removeTarget) {
          await db(pushSubscriptionsTable)
            .where({ id: subscription.id })
            .delete();
          removed += 1;
        }
      }
    }

    return { sent, failed, removed };
  }

  private async sendEncrypted(
    db: Knex,
    subscription: PushSubscriptionRow,
    payload: WebPushPayload,
    urgency: "high" | "normal",
  ): Promise<DeliveryOutcome> {
    let url: URL;
    try {
      url = validatePushEndpointUrl(subscription.endpoint);
      if (!this.skipDnsCheck) {
        await assertPublicDns(url.hostname);
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Blocked push endpoint";
      await this.recordError(db, subscription.id, message);
      return { status: "failed", error: message };
    }

    try {
      const vapid = await resolveVapidConfig(db, this.env, this.browserOrigin);
      const authorization = createVapidAuthorizationHeader({
        audience: url.origin,
        subject: vapid.subject,
        publicKey: vapid.publicKey,
        privateKey: vapid.privateKey,
      });
      const encryptedBody = encryptWebPushPayload(JSON.stringify(payload), {
        p256dh: subscription.p256dh,
        auth: subscription.auth,
      });

      const response = await this.transport({
        url: url.toString(),
        headers: {
          authorization,
          "content-encoding": "aes128gcm",
          "content-type": "application/octet-stream",
          ttl: "86400",
          urgency,
        },
        body: encryptedBody,
      });

      if (response.status >= 200 && response.status < 300) {
        await db(pushSubscriptionsTable)
          .where({ id: subscription.id })
          .update({ last_used_at: db.fn.now(), last_error: null });
        return { status: "sent" };
      }

      if (response.status === 404 || response.status === 410) {
        return {
          status: "failed",
          error: `Push subscription expired (${response.status})`,
          removeTarget: true,
        };
      }

      const errorMessage = `Push service responded with HTTP ${response.status}`;
      await this.recordError(db, subscription.id, errorMessage);
      if (response.status === 429 || response.status >= 500) {
        return { status: "retry", error: errorMessage };
      }
      return { status: "failed", error: errorMessage };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Push delivery request failed";
      await this.recordError(db, subscription.id, message);
      return { status: "retry", error: message };
    }
  }

  private async recordError(
    db: Knex,
    subscriptionId: string,
    message: string,
  ): Promise<void> {
    await db(pushSubscriptionsTable)
      .where({ id: subscriptionId })
      .update({ last_error: message.slice(0, 256) })
      .catch(() => undefined);
  }
}
