import type { Knex } from "knex";
import type { NotificationRecord } from "@asmblyr-collaborative/kit";
import {
  grantFor,
  loadPrincipalAccess,
  type Access,
} from "../permissions/access.js";
import { createItemsService } from "../plugins/items.js";
import { ItemError, parseItemId } from "../items/validation.js";
import { listCollections } from "../collections/catalog-repository.js";
import { resolveRecordLabels } from "../items/record-labels.js";

export async function notificationTarget(
  db: Knex,
  access: Access,
  target: NotificationRecord,
) {
  if (
    !/^[a-z][a-z0-9_]{0,62}$/.test(target.collection) ||
    /^(asmblyr_|plugin_)/i.test(target.collection) ||
    typeof target.item !== "string" ||
    !target.item ||
    target.item.length > 255
  ) {
    throw new ItemError("Invalid notification target", 400);
  }
  const { data } = await createItemsService(db, access).get(
    target.collection,
    target.item,
    { fields: [] },
  );
  const collection = await db("asmblyr_collections")
    .where({ name: target.collection })
    .first<{ id: string }>("id");
  if (!collection) {
    throw new ItemError("Collection not found", 404);
  }
  return { collection_id: collection.id, item: String(Object.values(data)[0]) };
}

export async function canReadNotification(
  db: Knex,
  access: Access,
  target: NotificationRecord,
): Promise<boolean> {
  try {
    await notificationTarget(db, access, target);
    return true;
  } catch (error) {
    const status = (error as { statusCode?: number }).statusCode;
    if (status === 403 || status === 404) {
      return false;
    }
    throw error;
  }
}

/**
 * Batch-checks read access (including row rules) and resolves display labels
 * per collection, eliminating the N+1 query pattern on GET /notifications.
 */
export async function resolveAccessibleRecordLabels(
  db: Knex,
  access: Access,
  records: readonly NotificationRecord[],
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  if (!records.length) {
    return result;
  }
  const byCollection = new Map<string, Set<string>>();
  for (const record of records) {
    if (
      !/^[a-z][a-z0-9_]{0,62}$/.test(record.collection) ||
      /^(asmblyr_|plugin_)/i.test(record.collection) ||
      !record.item
    ) {
      continue;
    }
    let ids = byCollection.get(record.collection);
    if (!ids) {
      ids = new Set<string>();
      byCollection.set(record.collection, ids);
    }
    ids.add(record.item);
  }
  if (!byCollection.size) {
    return result;
  }
  const catalog = await listCollections(db);
  const catalogByName = new Map(catalog.map((entry) => [entry.name, entry]));
  for (const [collectionName, rawIds] of byCollection) {
    const collection = catalogByName.get(collectionName);
    if (!collection || !grantFor(access, collectionName, "read")) {
      continue;
    }
    const validIds: string[] = [];
    const canonicalToRaw = new Map<string, string[]>();
    for (const rawId of rawIds) {
      try {
        const parsed = String(parseItemId(rawId, collection.primaryKey.type));
        validIds.push(parsed);
        const list = canonicalToRaw.get(parsed) ?? [];
        list.push(rawId);
        canonicalToRaw.set(parsed, list);
      } catch {
        // Stale or malformed item key for the collection PK type is treated as unreadable.
      }
    }
    if (!validIds.length) {
      continue;
    }
    const labels = await resolveRecordLabels(
      db,
      collectionName,
      [...new Set(validIds)],
      access,
      catalog,
    );
    for (const [canonicalId, label] of Object.entries(labels)) {
      const matched = canonicalToRaw.get(canonicalId) ?? [canonicalId];
      for (const rawId of matched) {
        result.set(JSON.stringify([collectionName, rawId]), label);
      }
    }
  }
  return result;
}

/** Compile the recipient's current row/field rules without impersonating a request. */
export async function recipientAccess(
  db: Knex,
  id: string,
): Promise<Access | null> {
  const user = await db("asmblyr_users").where({ id, status: "active" }).first<{
    id: string;
    email: string;
    superuser: boolean;
  }>("id", "email", "superuser");
  if (!user) {
    return null;
  }
  return loadPrincipalAccess(db, {
    ...user,
    kind: "user",
    sessionId: "notification-delivery",
  });
}
