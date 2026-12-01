import type { FastifyInstance } from "fastify";
import type { Knex } from "knex";
import { loadAccess } from "../permissions/access.js";
import { requireSettingsRead, requireSettingsSection } from "./access.js";
import { parseNavigationSettings } from "./navigation.js";
import {
  loadNavigationSettings,
  saveNavigationSettings,
} from "./navigation-repository.js";

export function registerNavigationSettingsRoutes(
  app: FastifyInstance,
  database: Knex | null,
): void {
  const db = () => {
    if (!database) {
      throw Object.assign(new Error("Database is not configured"), {
        statusCode: 503,
      });
    }
    return database;
  };

  app.get("/navigation", async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    await loadAccess(db(), request.headers.authorization);
    return { data: await loadNavigationSettings(db()) };
  });

  app.get("/settings/navigation", async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    await requireSettingsRead(db(), request, "plugins");
    return { data: await loadNavigationSettings(db()) };
  });

  app.put(
    "/settings/navigation",
    { bodyLimit: 64_000 },
    async (request, reply) => {
      reply.header("Cache-Control", "no-store");
      const actor = await requireSettingsSection(db(), request, "plugins");
      const value = parseNavigationSettings(request.body);
      await saveNavigationSettings(db(), actor.id, value);
      return { data: value };
    },
  );
}
