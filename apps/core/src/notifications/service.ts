import type { Knex } from "knex";
import type {
  AdaptiveCardExecuteAction,
  NotificationActionResult,
  NotificationItem,
  NotificationListOptions,
  NotificationReadAllInput,
  NotificationResult,
} from "@asmblyr-collaborative/contracts";
import type { NotificationActionBinding } from "@asmblyr-collaborative/kit";
import type { Access } from "../permissions/access.js";
import { requireHuman } from "../permissions/access.js";
import { ItemError } from "../items/validation.js";
import {
  canReadNotification,
  resolveAccessibleRecordLabels,
} from "./access.js";
import {
  inboxRows,
  inboxTable,
  notifyUserInbox,
  type InboxRow,
} from "./repository.js";
import {
  validateActionBindingPath,
  validateActionInputs,
} from "./validation.js";

export type ActionDispatcher = (
  binding: NotificationActionBinding,
  payload: Record<string, unknown>,
) => Promise<{ statusCode: number; body: unknown }>;

function presentRow(
  row: InboxRow,
  label: string | undefined,
): NotificationItem {
  const itemLabel = label && label !== row.item ? label : null;
  return {
    id: row.id,
    source: row.source,
    category: row.category ?? "comment",
    title: row.title ?? null,
    panelId: row.panel_id ?? null,
    targetId: row.target_id ?? null,
    collection: row.collection,
    collectionDisplayName: row.collection_display_name,
    item: row.item,
    itemLabel,
    actorId: row.actor_id ?? null,
    actorName: row.actor_name,
    preview: row.preview,
    card: row.card ?? null,
    createdAt: row.created_at.toISOString(),
    readAt: row.read_at?.toISOString() ?? null,
  };
}

function extractResponseMessage(body: unknown): string | undefined {
  if (!body || typeof body !== "object") {
    return undefined;
  }
  const record = body as Record<string, unknown>;
  if (typeof record.message === "string" && record.message.trim()) {
    return record.message.trim();
  }
  if (record.error && typeof record.error === "object") {
    const nested = record.error as Record<string, unknown>;
    if (typeof nested.message === "string" && nested.message.trim()) {
      return nested.message.trim();
    }
  }
  return undefined;
}

export class NotificationsService {
  constructor(
    private readonly db: Knex,
    private readonly access: Access,
    private readonly sources: ReadonlySet<string>,
  ) {
    requireHuman(access);
  }

  async list(
    limitOrOptions: number | NotificationListOptions,
  ): Promise<NotificationResult> {
    const options: NotificationListOptions =
      typeof limitOrOptions === "number"
        ? { limit: limitOrOptions }
        : limitOrOptions;
    const limit = options.limit ?? 50;
    const clock = await this.db
      .select({ now: this.db.fn.now() })
      .first<{ now: Date }>();
    const rows = await inboxRows(this.db, this.access.principal.id);
    const activeRows = rows.filter((row) => this.sources.has(row.source));
    const labels = await resolveAccessibleRecordLabels(
      this.db,
      this.access,
      activeRows.map((row) => ({ collection: row.collection, item: row.item })),
    );

    const accessible: { row: InboxRow; label: string }[] = [];
    for (const row of activeRows) {
      const key = JSON.stringify([row.collection, row.item]);
      const label = labels.get(key);
      if (label === undefined) {
        continue;
      }
      if (options.source && row.source !== options.source) {
        continue;
      }
      if (options.category && row.category !== options.category) {
        continue;
      }
      accessible.push({ row, label });
    }

    const unread = accessible.filter(({ row }) => !row.read_at).length;
    const filtered = options.unreadOnly
      ? accessible.filter(({ row }) => !row.read_at)
      : accessible;

    return {
      unread,
      total: filtered.length,
      readBefore: clock!.now.toISOString(),
      data: filtered
        .slice(0, limit)
        .map(({ row, label }) => presentRow(row, label)),
    };
  }

  async read(id: string): Promise<void> {
    const row = await this.loadAccessibleRow(id);
    const updated = await this.db(inboxTable)
      .where({ id: row.id, user_id: this.access.principal.id })
      .whereNull("read_at")
      .update({ read_at: this.db.fn.now() });
    if (updated > 0) {
      await notifyUserInbox(this.db, this.access.principal.id, "read", row.id);
    }
  }

  async readAll(
    beforeOrInput: string | NotificationReadAllInput,
  ): Promise<void> {
    const input: NotificationReadAllInput =
      typeof beforeOrInput === "string"
        ? { before: beforeOrInput }
        : beforeOrInput;

    // Validate snapshot boundary against PostgreSQL clock to avoid Node/DB clock skew.
    const check = await this.db
      .select({
        valid: this.db.raw("?::timestamptz <= NOW()", [input.before]),
      })
      .first<{ valid: boolean }>();
    if (!check?.valid) {
      throw new ItemError("Expected a past inbox snapshot timestamp", 400);
    }

    const allowedSources = [...this.sources];
    if (!allowedSources.length) {
      return;
    }

    const query = this.db(inboxTable)
      .where({ user_id: this.access.principal.id })
      .whereIn("source", allowedSources)
      .where("created_at", "<=", input.before)
      .whereNull("read_at");

    if (input.source) {
      query.where("source", input.source);
    }
    if (input.category) {
      query.where("category", input.category);
    }

    const updated = await query.update({ read_at: this.db.fn.now() });
    if (updated > 0) {
      await notifyUserInbox(this.db, this.access.principal.id, "read_all");
    }
  }

  async executeAction(
    id: string,
    actionId: string,
    rawInputs: unknown,
    dispatch: ActionDispatcher,
  ): Promise<NotificationActionResult> {
    const row = await this.loadAccessibleRow(id);
    const action = row.card?.actions?.find(
      (entry): entry is AdaptiveCardExecuteAction =>
        entry.type === "Action.Execute" && entry.id === actionId,
    );
    const binding = row.action_bindings?.[actionId];
    if (!action || !binding) {
      throw new ItemError("Notification action not found", 404);
    }

    validateActionBindingPath(row.source, binding.path);
    const inputs = validateActionInputs(
      rawInputs,
      row.card,
      action.associatedInputs ?? "auto",
    );

    const payload: Record<string, unknown> = {
      ...(binding.data ?? {}),
      inputs,
      notificationId: row.id,
      eventId: row.event_id,
      collection: row.collection,
      item: row.item,
      ...(row.target_id ? { targetId: row.target_id } : {}),
    };

    const response = await dispatch(binding, payload);
    if (response.statusCode < 200 || response.statusCode >= 300) {
      const message =
        extractResponseMessage(response.body) ?? "Notification action failed";
      const status =
        response.statusCode >= 400 && response.statusCode < 500
          ? response.statusCode
          : 502;
      throw new ItemError(message, status);
    }

    if (binding.markReadOnSuccess !== false) {
      await this.db(inboxTable)
        .where({ id: row.id, user_id: this.access.principal.id })
        .whereNull("read_at")
        .update({ read_at: this.db.fn.now() });
    }

    const refreshedRows = await inboxRows(
      this.db,
      this.access.principal.id,
    ).where("n.id", row.id);
    const refreshed = refreshedRows[0];
    let notification: NotificationItem | null = null;
    if (refreshed && this.sources.has(refreshed.source)) {
      const labels = await resolveAccessibleRecordLabels(this.db, this.access, [
        { collection: refreshed.collection, item: refreshed.item },
      ]);
      const label = labels.get(
        JSON.stringify([refreshed.collection, refreshed.item]),
      );
      if (label !== undefined) {
        notification = presentRow(refreshed, label);
      }
    }

    await notifyUserInbox(this.db, this.access.principal.id, "updated", row.id);
    return {
      status: "ok",
      message: extractResponseMessage(response.body),
      notification,
    };
  }

  private async loadAccessibleRow(id: string): Promise<InboxRow> {
    const rows = await inboxRows(this.db, this.access.principal.id).where(
      "n.id",
      id,
    );
    const row = rows[0];
    if (
      !row ||
      !this.sources.has(row.source) ||
      !(await canReadNotification(this.db, this.access, {
        collection: row.collection,
        item: row.item,
      }))
    ) {
      throw new ItemError("Notification not found", 404);
    }
    return row;
  }
}
