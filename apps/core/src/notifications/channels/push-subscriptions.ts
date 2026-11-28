import type { Knex } from "knex";
import { isIP } from "node:net";
import type {
  PushSubscriptionInput,
  PushSubscriptionSummary,
} from "@asmblyr-collaborative/contracts";
import { isBlockedIp } from "../../auth/sso/avatar-validation.js";
import { ItemError } from "../../items/validation.js";
import {
  validateAuthSecret,
  validateP256PublicKey,
} from "./web-push-crypto.js";

export const pushSubscriptionsTable = "asmblyr_notification_push_subscriptions";
export const MAX_PUSH_SUBSCRIPTIONS_PER_USER = 15;

export interface PushSubscriptionRow {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  device_label: string | null;
  user_agent: string | null;
  created_at: Date;
  last_used_at: Date | null;
  last_error: string | null;
}

export function validatePushEndpointUrl(raw: unknown): URL {
  if (
    typeof raw !== "string" ||
    !raw ||
    raw.length > 2048 ||
    /[\u0000-\u001f\u007f]/.test(raw)
  ) {
    throw new ItemError("Invalid push endpoint URL", 400);
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ItemError("Invalid push endpoint URL", 400);
  }
  if (url.protocol !== "https:") {
    throw new ItemError("Push endpoint must use HTTPS", 400);
  }
  if (url.username || url.password || url.hash) {
    throw new ItemError(
      "Push endpoint cannot include credentials or fragment",
      400,
    );
  }
  const hostname = url.hostname.toLowerCase();
  if (
    !hostname ||
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal")
  ) {
    throw new ItemError("Push endpoint host is not allowed", 400);
  }
  if (isIP(hostname.replace(/^\[|\]$/g, "")) && isBlockedIp(hostname)) {
    throw new ItemError("Push endpoint IP address is not allowed", 400);
  }
  return url;
}

export function parsePushSubscriptionInput(
  raw: unknown,
): PushSubscriptionInput {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new ItemError("Invalid push subscription payload", 400);
  }
  const body = raw as Record<string, unknown>;
  for (const key of Object.keys(body)) {
    if (!["endpoint", "keys", "deviceLabel"].includes(key)) {
      throw new ItemError(
        `Unexpected field "${key}" in push subscription`,
        400,
      );
    }
  }
  const url = validatePushEndpointUrl(body.endpoint);
  if (!body.keys || typeof body.keys !== "object" || Array.isArray(body.keys)) {
    throw new ItemError("Push subscription requires encryption keys", 400);
  }
  const keys = body.keys as Record<string, unknown>;
  for (const key of Object.keys(keys)) {
    if (key !== "p256dh" && key !== "auth") {
      throw new ItemError(`Unexpected push key "${key}"`, 400);
    }
  }
  if (typeof keys.p256dh !== "string" || typeof keys.auth !== "string") {
    throw new ItemError("Push subscription requires p256dh and auth keys", 400);
  }
  try {
    validateP256PublicKey(keys.p256dh);
    validateAuthSecret(keys.auth);
  } catch (error) {
    throw new ItemError(
      error instanceof Error ? error.message : "Invalid push encryption keys",
      400,
    );
  }

  let deviceLabel: string | undefined;
  if (body.deviceLabel !== undefined) {
    if (
      typeof body.deviceLabel !== "string" ||
      body.deviceLabel.length > 120 ||
      /[\u0000-\u001f\u007f]/.test(body.deviceLabel)
    ) {
      throw new ItemError("Invalid deviceLabel", 400);
    }
    const trimmed = body.deviceLabel.trim();
    if (trimmed) {
      deviceLabel = trimmed;
    }
  }

  return {
    endpoint: url.toString(),
    keys: {
      p256dh: keys.p256dh,
      auth: keys.auth,
    },
    ...(deviceLabel ? { deviceLabel } : {}),
  };
}

export function presentPushSubscription(
  row: PushSubscriptionRow,
): PushSubscriptionSummary {
  let endpointOrigin = "";
  try {
    endpointOrigin = new URL(row.endpoint).origin;
  } catch {
    endpointOrigin = "";
  }
  return {
    id: row.id,
    deviceLabel: row.device_label,
    endpointOrigin,
    createdAt: row.created_at.toISOString(),
    lastUsedAt: row.last_used_at?.toISOString() ?? null,
    lastError: row.last_error,
  };
}

export async function listUserPushSubscriptions(
  db: Knex,
  userId: string,
): Promise<PushSubscriptionSummary[]> {
  const rows = await db<PushSubscriptionRow>(pushSubscriptionsTable)
    .where({ user_id: userId })
    .orderBy("created_at", "desc");
  return rows.map(presentPushSubscription);
}

export async function upsertPushSubscription(
  db: Knex,
  userId: string,
  rawInput: unknown,
  userAgent?: string,
): Promise<PushSubscriptionSummary> {
  const input = parsePushSubscriptionInput(rawInput);
  const sanitizedUa =
    userAgent?.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 256) || null;

  const saved = await db.transaction(async (trx) => {
    const existing = await trx<PushSubscriptionRow>(pushSubscriptionsTable)
      .where({ user_id: userId, endpoint: input.endpoint })
      .first();
    if (existing) {
      const [updated] = await trx<PushSubscriptionRow>(pushSubscriptionsTable)
        .where({ id: existing.id })
        .update({
          p256dh: input.keys.p256dh,
          auth: input.keys.auth,
          device_label: input.deviceLabel ?? existing.device_label,
          user_agent: sanitizedUa ?? existing.user_agent,
          last_error: null,
        })
        .returning("*");
      return updated;
    }

    const existingRows = await trx<PushSubscriptionRow>(pushSubscriptionsTable)
      .where({ user_id: userId })
      .orderBy("created_at", "asc")
      .select("id");
    if (existingRows.length >= MAX_PUSH_SUBSCRIPTIONS_PER_USER) {
      const overflow = existingRows
        .slice(0, existingRows.length - MAX_PUSH_SUBSCRIPTIONS_PER_USER + 1)
        .map((row) => row.id);
      await trx(pushSubscriptionsTable).whereIn("id", overflow).delete();
    }

    const [inserted] = await trx<PushSubscriptionRow>(pushSubscriptionsTable)
      .insert({
        user_id: userId,
        endpoint: input.endpoint,
        p256dh: input.keys.p256dh,
        auth: input.keys.auth,
        device_label: input.deviceLabel ?? null,
        user_agent: sanitizedUa,
      })
      .returning("*");
    return inserted;
  });

  return presentPushSubscription(saved);
}

export async function deletePushSubscription(
  db: Knex,
  userId: string,
  id: string,
): Promise<void> {
  const deleted = await db(pushSubscriptionsTable)
    .where({ id, user_id: userId })
    .delete();
  if (!deleted) {
    throw new ItemError("Push subscription not found", 404);
  }
}
