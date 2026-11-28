import type { FastifyInstance } from "fastify";
import type { Knex } from "knex";
import {
  isNotificationCategory,
  type NotificationCategory,
} from "@asmblyr-collaborative/contracts";
import type { LoadedPlugin } from "../plugins/definition.js";
import { loadAccess } from "../permissions/access.js";
import { ItemError } from "../items/validation.js";
import { CORE_NOTIFICATION_SOURCE } from "./repository.js";
import { NotificationsService } from "./service.js";

const uuidPattern = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const actionIdPattern = /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/;
const sourcePattern = /^[a-z][a-z0-9_-]{0,62}$/;
const isoTimestampPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

export function registerNotificationRoutes(
  app: FastifyInstance,
  database: Knex | null,
  plugins: readonly LoadedPlugin[],
): void {
  const sources = new Set<string>([
    CORE_NOTIFICATION_SOURCE,
    ...plugins
      .filter((plugin) => plugin.capabilities?.includes("notifications"))
      .map((plugin) => plugin.namespace)
      .filter((source): source is string => Boolean(source)),
  ]);

  async function service(authorization?: string) {
    if (!database) {
      throw Object.assign(new Error("Database is not configured"), {
        statusCode: 503,
      });
    }
    return new NotificationsService(
      database,
      await loadAccess(database, authorization),
      sources,
    );
  }

  app.get<{
    Querystring: {
      limit?: string;
      unreadOnly?: string;
      category?: string;
      source?: string;
    };
  }>("/notifications", async (request, reply) => {
    const inbox = await service(request.headers.authorization);
    const limit = request.query.limit ?? "50";
    if (!/^[1-9]\d{0,2}$/.test(limit) || Number(limit) > 200) {
      throw new ItemError("Invalid notification limit", 400);
    }
    let unreadOnly = false;
    if (request.query.unreadOnly !== undefined) {
      if (
        request.query.unreadOnly !== "true" &&
        request.query.unreadOnly !== "false"
      ) {
        throw new ItemError("Invalid unreadOnly filter", 400);
      }
      unreadOnly = request.query.unreadOnly === "true";
    }
    let category: NotificationCategory | undefined;
    if (request.query.category !== undefined && request.query.category !== "") {
      if (!isNotificationCategory(request.query.category)) {
        throw new ItemError("Invalid notification category filter", 400);
      }
      category = request.query.category;
    }
    let source: string | undefined;
    if (request.query.source !== undefined && request.query.source !== "") {
      if (!sourcePattern.test(request.query.source)) {
        throw new ItemError("Invalid notification source filter", 400);
      }
      source = request.query.source;
    }
    reply.header("Cache-Control", "no-store");
    return inbox.list({
      limit: Number(limit),
      unreadOnly,
      category,
      source,
    });
  });

  app.post<{ Params: { id: string } }>(
    "/notifications/:id/read",
    async (request, reply) => {
      const inbox = await service(request.headers.authorization);
      if (!uuidPattern.test(request.params.id)) {
        throw new ItemError("Invalid notification id", 400);
      }
      await inbox.read(request.params.id);
      return reply.header("Cache-Control", "no-store").code(204).send();
    },
  );

  app.post("/notifications/read-all", async (request, reply) => {
    const inbox = await service(request.headers.authorization);
    const body = request.body as {
      before?: unknown;
      source?: unknown;
      category?: unknown;
    } | null;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new ItemError("Expected a past inbox snapshot timestamp", 400);
    }
    for (const key of Object.keys(body)) {
      if (!["before", "source", "category"].includes(key)) {
        throw new ItemError("Unexpected field in read-all request", 400);
      }
    }
    const before = body.before;
    if (
      typeof before !== "string" ||
      !isoTimestampPattern.test(before) ||
      !Number.isFinite(Date.parse(before))
    ) {
      throw new ItemError("Expected a past inbox snapshot timestamp", 400);
    }
    let source: string | undefined;
    if (body.source !== undefined) {
      if (typeof body.source !== "string" || !sourcePattern.test(body.source)) {
        throw new ItemError("Invalid notification source filter", 400);
      }
      source = body.source;
    }
    let category: NotificationCategory | undefined;
    if (body.category !== undefined) {
      if (!isNotificationCategory(body.category)) {
        throw new ItemError("Invalid notification category filter", 400);
      }
      category = body.category;
    }
    await inbox.readAll({ before, source, category });
    return reply.header("Cache-Control", "no-store").code(204).send();
  });

  app.post<{ Params: { id: string; actionId: string } }>(
    "/notifications/:id/actions/:actionId",
    async (request, reply) => {
      const inbox = await service(request.headers.authorization);
      if (!uuidPattern.test(request.params.id)) {
        throw new ItemError("Invalid notification id", 400);
      }
      if (!actionIdPattern.test(request.params.actionId)) {
        throw new ItemError("Invalid notification action id", 400);
      }
      const body = (request.body ?? {}) as { inputs?: unknown };
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        throw new ItemError("Invalid action request body", 400);
      }
      for (const key of Object.keys(body)) {
        if (key !== "inputs") {
          throw new ItemError("Unexpected field in action request", 400);
        }
      }

      const result = await inbox.executeAction(
        request.params.id,
        request.params.actionId,
        body.inputs,
        async (binding, payload) => {
          const headers: Record<string, string> = {
            "content-type": "application/json",
          };
          if (request.headers.authorization) {
            headers.authorization = request.headers.authorization;
          }
          const injected = await app.inject({
            method: binding.method,
            url: binding.path,
            headers,
            payload: JSON.stringify(payload),
          });
          let parsed: unknown = undefined;
          if (injected.body) {
            try {
              parsed = JSON.parse(injected.body);
            } catch {
              parsed = { message: injected.body };
            }
          }
          return { statusCode: injected.statusCode, body: parsed };
        },
      );
      reply.header("Cache-Control", "no-store");
      return result;
    },
  );
}
