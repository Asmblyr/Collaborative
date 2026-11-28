import type { FastifyInstance } from "fastify";
import type { Knex } from "knex";
import { loadAccess, requireHuman } from "../../permissions/access.js";
import { ItemError } from "../../items/validation.js";
import {
  getNotificationPreferences,
  updateNotificationPreferences,
} from "./preferences.js";
import {
  deletePushSubscription,
  listUserPushSubscriptions,
  upsertPushSubscription,
} from "./push-subscriptions.js";
import { resolveVapidConfig } from "./vapid.js";
import type { WebPushChannelAdapter } from "./web-push-adapter.js";

const uuidPattern = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export function registerNotificationChannelRoutes(
  app: FastifyInstance,
  database: Knex | null,
  webPush: WebPushChannelAdapter,
  options: { env?: NodeJS.ProcessEnv; browserOrigin?: string } = {},
): void {
  function requireDb(): Knex {
    if (!database) {
      throw Object.assign(new Error("Database is not configured"), {
        statusCode: 503,
      });
    }
    return database;
  }

  async function requireHumanUserId(authorization?: string): Promise<string> {
    const db = requireDb();
    const access = await loadAccess(db, authorization);
    requireHuman(access);
    return access.principal.id;
  }

  app.get("/notifications/preferences", async (request, reply) => {
    const userId = await requireHumanUserId(request.headers.authorization);
    reply.header("Cache-Control", "no-store");
    return getNotificationPreferences(requireDb(), userId);
  });

  app.put("/notifications/preferences", async (request, reply) => {
    const userId = await requireHumanUserId(request.headers.authorization);
    reply.header("Cache-Control", "no-store");
    return updateNotificationPreferences(requireDb(), userId, request.body);
  });

  app.get("/notifications/push/config", async (request, reply) => {
    await requireHumanUserId(request.headers.authorization);
    const vapid = await resolveVapidConfig(
      requireDb(),
      options.env,
      options.browserOrigin,
    );
    reply.header("Cache-Control", "no-store");
    return {
      supported: true,
      vapidPublicKey: vapid.publicKey,
    };
  });

  app.get("/notifications/push/subscriptions", async (request, reply) => {
    const userId = await requireHumanUserId(request.headers.authorization);
    reply.header("Cache-Control", "no-store");
    return {
      data: await listUserPushSubscriptions(requireDb(), userId),
    };
  });

  app.post("/notifications/push/subscriptions", async (request, reply) => {
    const userId = await requireHumanUserId(request.headers.authorization);
    const userAgent =
      typeof request.headers["user-agent"] === "string"
        ? request.headers["user-agent"]
        : undefined;
    const data = await upsertPushSubscription(
      requireDb(),
      userId,
      request.body,
      userAgent,
    );
    return reply.header("Cache-Control", "no-store").code(201).send({ data });
  });

  app.delete<{ Params: { id: string } }>(
    "/notifications/push/subscriptions/:id",
    async (request, reply) => {
      const userId = await requireHumanUserId(request.headers.authorization);
      if (!uuidPattern.test(request.params.id)) {
        throw new ItemError("Invalid push subscription id", 400);
      }
      await deletePushSubscription(requireDb(), userId, request.params.id);
      return reply.header("Cache-Control", "no-store").code(204).send();
    },
  );

  app.post("/notifications/push/test", async (request, reply) => {
    const userId = await requireHumanUserId(request.headers.authorization);
    const body = (request.body ?? {}) as { subscriptionId?: unknown };
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new ItemError("Invalid test push request", 400);
    }
    for (const key of Object.keys(body)) {
      if (key !== "subscriptionId") {
        throw new ItemError(`Unexpected field "${key}"`, 400);
      }
    }
    let subscriptionId: string | undefined;
    if (body.subscriptionId !== undefined) {
      if (
        typeof body.subscriptionId !== "string" ||
        !uuidPattern.test(body.subscriptionId)
      ) {
        throw new ItemError("Invalid push subscription id", 400);
      }
      subscriptionId = body.subscriptionId;
    }
    reply.header("Cache-Control", "no-store");
    return webPush.sendTest(requireDb(), userId, subscriptionId);
  });
}
