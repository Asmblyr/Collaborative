import {
  EndpointError,
  type HookNotifications,
  type RecordNotifications,
} from "@asmblyr-collaborative/kit";
import type { Knex } from "knex";
import { requireHuman, type Access } from "../permissions/access.js";
import type { LoadedPlugin } from "../plugins/definition.js";
import { notificationTarget } from "./access.js";
import {
  publishRecordNotification,
  removeSourceNotification,
  updateSourceNotification,
} from "./delivery.js";
import { subscriptionsTable } from "./repository.js";

function notificationSource(plugin: LoadedPlugin): string | undefined {
  if (!plugin.capabilities?.includes("notifications")) {
    return undefined;
  }
  const source = plugin.namespace;
  if (!source) {
    throw new Error("Notifications require a plugin namespace");
  }
  return source;
}

/** Core binds the source, author and recipients; plugins cannot supply arbitrary URLs. */
export function pluginNotifications(
  db: Knex,
  access: Access,
  plugin: LoadedPlugin,
): RecordNotifications | undefined {
  const source = notificationSource(plugin);
  if (!source) {
    return undefined;
  }
  const notifications: RecordNotifications = {
    async following(target) {
      requireHuman(access);
      const canonical = await notificationTarget(db, access, target);
      const row = await db(subscriptionsTable)
        .where({ ...canonical, source, user_id: access.principal.id })
        .first<{ enabled: boolean }>("enabled");
      return row?.enabled ?? false;
    },
    async follow(target, enabled) {
      requireHuman(access);
      if (typeof enabled !== "boolean") {
        throw new EndpointError(
          400,
          "INVALID_SUBSCRIPTION",
          "Expected boolean enabled",
        );
      }
      const canonical = await notificationTarget(db, access, target);
      await db(subscriptionsTable)
        .insert({ ...canonical, source, user_id: access.principal.id, enabled })
        .onConflict(["user_id", "source", "collection_id", "item"])
        .merge({ enabled });
    },
    async publish(input) {
      await publishRecordNotification(db, access, source, input);
    },
    async remove(eventId) {
      await removeSourceNotification(db, source, eventId);
    },
    async update(eventId, previewOrPatch) {
      await updateSourceNotification(db, source, eventId, previewOrPatch);
    },
  };
  return Object.freeze(notifications);
}

/** Transactional subset exposed to HookContext for plugins with notifications capability. */
export function hookNotifications(
  transaction: Knex.Transaction,
  access: Access,
  plugin: LoadedPlugin,
): HookNotifications | undefined {
  const source = notificationSource(plugin);
  if (!source) {
    return undefined;
  }
  const notifications: HookNotifications = {
    async publish(input) {
      await publishRecordNotification(transaction, access, source, input);
    },
    async remove(eventId) {
      await removeSourceNotification(transaction, source, eventId);
    },
    async update(eventId, previewOrPatch) {
      await updateSourceNotification(
        transaction,
        source,
        eventId,
        previewOrPatch,
      );
    },
  };
  return Object.freeze(notifications);
}
