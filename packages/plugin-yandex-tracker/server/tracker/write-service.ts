import {
  EndpointError,
  useStorage,
  type AsmblyrContext,
} from "@asmblyr-collaborative/kit";
import type {
  CreateTrackerIssueInput,
  CreateTrackerIssueOutput,
  RemoteTrackerQueue,
  TrackerConnectionTestResult,
  TrackerIssueLinkRecord,
} from "../../shared/types.ts";
import issueLinksCollection from "../collections/issue_links.ts";
import { evaluateQueueAccess, sanitizeCustomFields } from "./access.ts";
import {
  resolveTrackerRuntime,
  toIssueLinkRecord,
  toIssueSummary,
} from "./config.ts";

const UNIQUE_KEY_RE = /^[a-zA-Z0-9:._-]{1,160}$/;

function validateCreateInput(raw: unknown): CreateTrackerIssueInput {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new EndpointError(
      400,
      "TRACKER_INVALID_INPUT",
      "Ожидается JSON-объект задачи",
    );
  }
  const body = raw as Record<string, unknown>;
  const queue =
    typeof body.queue === "string" ? body.queue.trim().toUpperCase() : "";
  const summary = typeof body.summary === "string" ? body.summary.trim() : "";
  if (!queue || !/^[A-Z][A-Z0-9_]{0,31}$/.test(queue)) {
    throw new EndpointError(
      400,
      "TRACKER_INVALID_INPUT",
      "Некорректный ключ очереди",
    );
  }
  if (!summary || summary.length > 255) {
    throw new EndpointError(
      400,
      "TRACKER_INVALID_INPUT",
      "Заголовок задачи (summary) обязателен и не должен превышать 255 символов",
    );
  }
  const description =
    typeof body.description === "string" ? body.description : undefined;
  if (description && description.length > 20_000) {
    throw new EndpointError(
      400,
      "TRACKER_INVALID_INPUT",
      "Описание задачи превышает 20 000 символов",
    );
  }
  const uniqueKey =
    typeof body.uniqueKey === "string" && body.uniqueKey.trim()
      ? body.uniqueKey.trim()
      : undefined;
  if (uniqueKey && !UNIQUE_KEY_RE.test(uniqueKey)) {
    throw new EndpointError(
      400,
      "TRACKER_INVALID_INPUT",
      "Некорректный ключ идемпотентности (uniqueKey)",
    );
  }

  let sourceRecord: { collection: string; itemId: string } | undefined;
  if (body.sourceRecord !== undefined) {
    if (
      !body.sourceRecord ||
      typeof body.sourceRecord !== "object" ||
      Array.isArray(body.sourceRecord)
    ) {
      throw new EndpointError(
        400,
        "TRACKER_INVALID_INPUT",
        "sourceRecord должен содержать collection и itemId",
      );
    }
    const rec = body.sourceRecord as Record<string, unknown>;
    const collection =
      typeof rec.collection === "string" ? rec.collection.trim() : "";
    const itemId =
      typeof rec.itemId === "string" || typeof rec.itemId === "number"
        ? String(rec.itemId).trim()
        : "";
    if (
      !collection ||
      !itemId ||
      collection.length > 128 ||
      itemId.length > 128
    ) {
      throw new EndpointError(
        400,
        "TRACKER_INVALID_INPUT",
        "Некорректный sourceRecord",
      );
    }
    sourceRecord = { collection, itemId };
  }

  let metadata: Record<string, unknown> | undefined;
  if (body.metadata !== undefined) {
    if (
      !body.metadata ||
      typeof body.metadata !== "object" ||
      Array.isArray(body.metadata)
    ) {
      throw new EndpointError(
        400,
        "TRACKER_INVALID_INPUT",
        "metadata должен быть JSON-объектом",
      );
    }
    if (JSON.stringify(body.metadata).length > 4096) {
      throw new EndpointError(
        400,
        "TRACKER_INVALID_INPUT",
        "Размер metadata не должен превышать 4 КБ",
      );
    }
    metadata = body.metadata as Record<string, unknown>;
  }

  const tags = Array.isArray(body.tags)
    ? body.tags
        .filter((t): t is string => typeof t === "string")
        .map((t) => t.trim())
        .filter((t) => t.length > 0 && t.length <= 64)
        .slice(0, 20)
    : undefined;

  return {
    queue,
    summary,
    description,
    type:
      typeof body.type === "string" && body.type.trim()
        ? body.type.trim().slice(0, 64)
        : undefined,
    priority:
      typeof body.priority === "string" && body.priority.trim()
        ? body.priority.trim().slice(0, 64)
        : undefined,
    tags,
    uniqueKey,
    sourceRecord,
    customFields:
      body.customFields && typeof body.customFields === "object"
        ? (body.customFields as Record<
            string,
            string | number | boolean | string[]
          >)
        : undefined,
    metadata,
  };
}

function buildDescriptionWithFooter(params: {
  baseDescription?: string;
  actorName: string;
  sourcePlugin: string;
  sourceRecord?: { collection: string; itemId: string };
  metadata?: Record<string, unknown>;
}): string {
  const lines = [
    "---",
    `Создано через Asmblyr Collaborative (${params.sourcePlugin === "direct" ? "API" : `плагин ${params.sourcePlugin}`})`,
    `Автор: ${params.actorName}`,
  ];
  if (params.sourceRecord) {
    lines.push(
      `Запись: ${params.sourceRecord.collection} / ${params.sourceRecord.itemId}`,
    );
  }
  if (params.metadata) {
    const scalarEntries = Object.entries(params.metadata)
      .filter(
        ([, value]) =>
          typeof value === "string" ||
          typeof value === "number" ||
          typeof value === "boolean",
      )
      .slice(0, 8);
    if (scalarEntries.length) {
      lines.push(
        `Метаданные: ${scalarEntries.map(([k, v]) => `${k}=${String(v)}`).join(", ")}`,
      );
    }
  }
  const footer = lines.join("\n");
  return params.baseDescription?.trim()
    ? `${params.baseDescription.trim()}\n\n${footer}`
    : footer;
}

export async function createTrackerIssue(
  context: AsmblyrContext,
  rawBody: unknown,
): Promise<CreateTrackerIssueOutput> {
  const input = validateCreateInput(rawBody);
  const runtime = await resolveTrackerRuntime(context);
  const rule = runtime.rulesByKey.get(input.queue);
  const sourcePlugin = context.callerPlugin || "direct";

  if (
    !rule ||
    !evaluateQueueAccess(rule, context.actor, {
      mcp: false,
      callerPlugin: context.callerPlugin,
    }).canCreate
  ) {
    throw new EndpointError(
      403,
      "TRACKER_CREATE_FORBIDDEN",
      `Нет прав на создание задач в очереди ${input.queue}`,
    );
  }

  // Verify caller actually has read access to the linked Collaborative record before associating it.
  if (input.sourceRecord) {
    await context.items.get(
      input.sourceRecord.collection,
      input.sourceRecord.itemId,
      { fields: [] },
    );
  }

  const linksStorage = useStorage(context, issueLinksCollection);

  // Idempotency check on Collaborative side before creating a duplicate issue in Tracker.
  if (input.uniqueKey) {
    const existing = await linksStorage.list({
      filter: {
        logic: "and",
        children: [{ field: "unique_key", op: "eq", value: input.uniqueKey }],
      },
      limit: 1,
    });
    if (existing.data.length > 0) {
      const link = toIssueLinkRecord(
        existing.data[0] as unknown as Record<string, unknown>,
      );
      return {
        created: false,
        issue: {
          key: link.issueKey,
          id: link.issueId,
          queue: link.queueKey,
          summary: link.summary,
          status: "existing",
          statusKey: "existing",
          priority: null,
          type: null,
          assignee: null,
          createdBy: link.createdByName,
          tags: [],
          createdAt: link.createdAt,
          updatedAt: link.createdAt,
          url: link.issueUrl,
        },
        link,
      };
    }
  }

  const customFields = sanitizeCustomFields(input.customFields, rule);
  const tagSet = new Set<string>();
  if (runtime.defaultTag) {
    tagSet.add(runtime.defaultTag);
  }
  if (context.callerPlugin) {
    tagSet.add(`collaborative:${context.callerPlugin}`);
  }
  for (const tag of input.tags ?? []) {
    tagSet.add(tag);
  }

  const actorName = context.actor.displayName || context.actor.id;
  const description = rule.appendActorFooter
    ? buildDescriptionWithFooter({
        baseDescription: input.description,
        actorName,
        sourcePlugin,
        sourceRecord: input.sourceRecord,
        metadata: input.metadata,
      })
    : input.description;

  const trackerBody: Record<string, unknown> = {
    ...customFields,
    queue: rule.queueKey,
    summary: input.summary,
    ...(description ? { description } : {}),
    ...(input.type || rule.defaultIssueType
      ? { type: input.type || rule.defaultIssueType }
      : {}),
    ...(input.priority || rule.defaultPriority
      ? { priority: input.priority || rule.defaultPriority }
      : {}),
    ...(tagSet.size ? { tags: [...tagSet] } : {}),
    ...(input.uniqueKey ? { unique: input.uniqueKey } : {}),
  };

  const createdRaw = await runtime.client.createIssue(trackerBody);
  const issue = toIssueSummary(createdRaw);

  const saved = await linksStorage.create({
    issue_key: issue.key,
    issue_id: issue.id,
    queue_key: issue.queue || rule.queueKey,
    issue_url: issue.url,
    summary: issue.summary || input.summary,
    created_by_id: context.actor.id,
    created_by_kind: context.actor.kind,
    created_by_name: actorName,
    source_plugin: sourcePlugin,
    source_collection: input.sourceRecord?.collection ?? null,
    source_item_id: input.sourceRecord?.itemId ?? null,
    unique_key: input.uniqueKey ?? null,
    metadata: (input.metadata ?? null) as
      | import("@asmblyr-collaborative/kit").JsonRecord
      | null,
  });

  const link = toIssueLinkRecord(saved as unknown as Record<string, unknown>);

  return {
    created: true,
    issue,
    link,
  };
}

export async function listIssueLinks(
  context: AsmblyrContext,
  query: {
    collection?: string;
    itemId?: string;
    issueKey?: string;
    sourcePlugin?: string;
    limit?: number;
  },
): Promise<{ data: TrackerIssueLinkRecord[] }> {
  const runtime = await resolveTrackerRuntime(context);
  const allowedQueues = new Set(
    runtime.rules
      .filter((rule) => {
        const evalResult = evaluateQueueAccess(rule, context.actor, {
          mcp: false,
          callerPlugin: context.callerPlugin,
        });
        return evalResult.canRead || evalResult.canCreate;
      })
      .map((rule) => rule.queueKey),
  );

  if (query.collection && query.itemId) {
    await context.items.get(query.collection, query.itemId, { fields: [] });
  }

  const conditions: Array<{
    field:
      | "source_collection"
      | "source_item_id"
      | "issue_key"
      | "source_plugin";
    op: "eq";
    value: string;
  }> = [];
  if (query.collection) {
    conditions.push({
      field: "source_collection",
      op: "eq",
      value: query.collection,
    });
  }
  if (query.itemId) {
    conditions.push({ field: "source_item_id", op: "eq", value: query.itemId });
  }
  if (query.issueKey) {
    conditions.push({
      field: "issue_key",
      op: "eq",
      value: query.issueKey.trim().toUpperCase(),
    });
  }
  if (query.sourcePlugin) {
    conditions.push({
      field: "source_plugin",
      op: "eq",
      value: query.sourcePlugin.trim(),
    });
  }

  const linksStorage = useStorage(context, issueLinksCollection);
  const limit = Math.max(1, Math.min(100, Math.trunc(query.limit ?? 50)));
  const rows = await linksStorage.list({
    ...(conditions.length
      ? { filter: { logic: "and", children: conditions } }
      : {}),
    limit,
    sort: "created_at",
    direction: "desc",
  });

  const visible = rows.data
    .map((row) => toIssueLinkRecord(row as unknown as Record<string, unknown>))
    .filter((link) => {
      if (!allowedQueues.has(link.queueKey)) {
        return false;
      }
      const rule = runtime.rulesByKey.get(link.queueKey);
      if (!rule) {
        return false;
      }
      if (rule.readScope === "none" && context.actor.superuser !== true) {
        // In create-only queues, non-superusers can only see links they themselves created.
        return link.createdById === context.actor.id;
      }
      return true;
    });

  return { data: visible };
}

export function requireTrackerAdmin(context: AsmblyrContext): void {
  if (context.actor.superuser !== true) {
    throw new EndpointError(
      403,
      "TRACKER_ADMIN_REQUIRED",
      "Операция доступна только администратору Collaborative",
    );
  }
}

export async function testTrackerConnection(
  context: AsmblyrContext,
): Promise<TrackerConnectionTestResult> {
  requireTrackerAdmin(context);
  const runtime = await resolveTrackerRuntime(context);
  const [me, remoteQueues] = await Promise.all([
    runtime.client.myself(),
    runtime.client.listQueues(),
  ]);
  const configuredKeys = new Set(
    runtime.rules.filter((r) => r.enabled).map((r) => r.queueKey),
  );
  const unscopedQueueCount = remoteQueues.filter(
    (q) => !configuredKeys.has(q.key),
  ).length;

  const warning =
    unscopedQueueCount > 0
      ? `Сервисный ключ видит ${remoteQueues.length} очередей в Трекере (${unscopedQueueCount} вне allowlist Collaborative). Для принципа минимальных привилегий рекомендуем ограничить права самого сервисного аккаунта в Яндекс Трекере только нужными очередями.`
      : null;

  return {
    ok: true,
    accountDisplay: me.display || me.login,
    orgType: runtime.orgType,
    orgId: runtime.orgId,
    authMode: runtime.authMode,
    remoteQueueCount: remoteQueues.length,
    configuredQueueCount: configuredKeys.size,
    unscopedQueueCount,
    warning,
  };
}

export async function listRemoteTrackerQueues(
  context: AsmblyrContext,
): Promise<{ data: RemoteTrackerQueue[] }> {
  requireTrackerAdmin(context);
  const runtime = await resolveTrackerRuntime(context);
  const queues = await runtime.client.listQueues();
  return { data: queues };
}
