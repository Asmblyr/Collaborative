import { EndpointError, type EndpointActor } from "@asmblyr-collaborative/kit";
import type {
  TrackerLinkedIssueRef,
  TrackerQueueRule,
  TrackerReadScope,
} from "../../shared/types.ts";
import type {
  RawTrackerIssue,
  RawTrackerLink,
  RawTrackerUserRef,
  TrackerUserIdentity,
} from "./client.ts";

const QUEUE_KEY_RE = /^[A-Z][A-Z0-9_]{0,31}$/;
const ISSUE_KEY_RE = /^([A-Z][A-Z0-9_]{0,31})-([1-9][0-9]{0,9})$/;
const CUSTOM_FIELD_KEY_RE = /^[a-zA-Z][a-zA-Z0-9_.-]{0,63}$/;
const RESERVED_TRACKER_FIELDS = new Set([
  "queue",
  "summary",
  "description",
  "type",
  "priority",
  "tags",
  "unique",
  "access",
  "createdBy",
  "author",
  "key",
  "id",
  "self",
]);

function stringList(value: unknown, maxItems = 100): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const unique = new Set<string>();
  for (const item of value) {
    if (typeof item === "string") {
      const trimmed = item.trim();
      if (trimmed && trimmed.length <= 128) {
        unique.add(trimmed);
      }
    }
    if (unique.size >= maxItems) {
      break;
    }
  }
  return [...unique];
}

function parseReadScope(value: unknown): TrackerReadScope {
  if (value === "none" || value === "own_only" || value === "queue") {
    return value;
  }
  return "none";
}

export function parseQueueRules(rawJson: string): TrackerQueueRule[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson || "[]");
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) {
    return [];
  }

  const seen = new Set<string>();
  const rules: TrackerQueueRule[] = [];

  for (const entry of parsed) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      continue;
    }
    const record = entry as Record<string, unknown>;
    const queueKey =
      typeof record.queueKey === "string"
        ? record.queueKey.trim().toUpperCase()
        : "";
    if (!QUEUE_KEY_RE.test(queueKey) || seen.has(queueKey)) {
      continue;
    }
    seen.add(queueKey);

    rules.push({
      queueKey,
      displayName:
        typeof record.displayName === "string" && record.displayName.trim()
          ? record.displayName.trim().slice(0, 120)
          : undefined,
      enabled: record.enabled !== false,
      readScope: parseReadScope(record.readScope),
      readPolicyIds: stringList(record.readPolicyIds, 100),
      createPolicyIds: stringList(record.createPolicyIds, 100),
      excludeTags: stringList(record.excludeTags, 50).map((t) =>
        t.toLowerCase(),
      ),
      allowMcpRead: record.allowMcpRead !== false,
      allowPluginCreate: record.allowPluginCreate !== false,
      allowedCustomFields: stringList(record.allowedCustomFields, 50).filter(
        (key) =>
          CUSTOM_FIELD_KEY_RE.test(key) && !RESERVED_TRACKER_FIELDS.has(key),
      ),
      defaultIssueType:
        typeof record.defaultIssueType === "string" &&
        record.defaultIssueType.trim()
          ? record.defaultIssueType.trim().slice(0, 64)
          : undefined,
      defaultPriority:
        typeof record.defaultPriority === "string" &&
        record.defaultPriority.trim()
          ? record.defaultPriority.trim().slice(0, 64)
          : undefined,
      appendActorFooter: record.appendActorFooter !== false,
    });
  }

  return rules;
}

export interface QueueAccessEvaluation {
  canRead: boolean;
  canCreate: boolean;
}

function hasAnyPolicy(
  actor: EndpointActor,
  allowedPolicyIds: readonly string[],
): boolean {
  if (actor.superuser === true) {
    return true;
  }
  if (!actor.policyIds?.length || !allowedPolicyIds.length) {
    return false;
  }
  const actorSet = new Set(actor.policyIds);
  return allowedPolicyIds.some((id) => actorSet.has(id));
}

/**
 * Default-deny queue RBAC evaluation.
 * Even superusers are strictly restricted to explicitly enabled queues in the allowlist.
 */
export function evaluateQueueAccess(
  rule: TrackerQueueRule,
  actor: EndpointActor,
  options: { mcp?: boolean; callerPlugin?: string | null } = {},
): QueueAccessEvaluation {
  if (!rule.enabled) {
    return { canRead: false, canCreate: false };
  }

  const canReadByPolicy =
    rule.readScope !== "none" && hasAnyPolicy(actor, rule.readPolicyIds);
  const canReadOwn =
    rule.readScope !== "own_only" ||
    (actor.kind === "user" && Boolean(actor.email));
  const canReadChannel = !options.mcp || rule.allowMcpRead;
  const canRead = canReadByPolicy && canReadOwn && canReadChannel;

  // MCP and AI assistant are strictly read-only in Phase 1.
  const canCreate =
    !options.mcp &&
    hasAnyPolicy(actor, rule.createPolicyIds) &&
    (!options.callerPlugin || rule.allowPluginCreate);

  return { canRead, canCreate };
}

export function parseIssueKey(raw: string): {
  issueKey: string;
  queueKey: string;
} {
  const normalized = raw.trim().toUpperCase();
  const match = ISSUE_KEY_RE.exec(normalized);
  if (!match) {
    throw new EndpointError(
      400,
      "TRACKER_INVALID_ISSUE_KEY",
      "Некорректный ключ задачи (ожидается формат QUEUE-123)",
    );
  }
  return { issueKey: normalized, queueKey: match[1] };
}

function matchesTrackerUser(
  ref: RawTrackerUserRef | undefined,
  identity: TrackerUserIdentity,
): boolean {
  if (!ref) {
    return false;
  }
  if (
    identity.id &&
    ((ref.uid !== undefined && String(ref.uid) === identity.id) ||
      ref.id === identity.id)
  ) {
    return true;
  }
  if (
    identity.login &&
    typeof ref.login === "string" &&
    ref.login.toLowerCase() === identity.login.toLowerCase()
  ) {
    return true;
  }
  if (
    typeof ref.email === "string" &&
    ref.email.trim().toLowerCase() === identity.email
  ) {
    return true;
  }
  return false;
}

/**
 * Post-fetch Confused Deputy guard:
 * 1. Verifies actual issue.queue.key matches the allowed queue rule (blocks moved-issue leaks like DEV-1 -> EXEC-9).
 * 2. Blocks issues with any excluded tag (case-insensitive, fail-closed).
 * 3. Blocks issues with explicit Tracker per-issue access restrictions unless the user is explicitly listed.
 * 4. Enforces own_only scope (author / assignee / follower must match the caller's Tracker identity).
 */
export function isIssueAllowedForActor(
  issue: RawTrackerIssue,
  rule: TrackerQueueRule,
  trackerUser: TrackerUserIdentity | null,
): boolean {
  const actualQueue =
    typeof issue.queue?.key === "string"
      ? issue.queue.key.trim().toUpperCase()
      : "";
  if (!actualQueue || actualQueue !== rule.queueKey) {
    return false;
  }

  if (rule.excludeTags.length && Array.isArray(issue.tags)) {
    const excluded = new Set(rule.excludeTags.map((tag) => tag.toLowerCase()));
    if (
      issue.tags.some(
        (tag) => typeof tag === "string" && excluded.has(tag.toLowerCase()),
      )
    ) {
      return false;
    }
  }

  // If the issue has per-issue restricted ACLs in Tracker, fail closed unless caller is explicitly listed.
  if (Array.isArray(issue.access) && issue.access.length > 0) {
    if (
      !trackerUser ||
      !issue.access.some((member) => matchesTrackerUser(member, trackerUser))
    ) {
      return false;
    }
  }

  if (rule.readScope === "own_only") {
    if (!trackerUser) {
      return false;
    }
    const isAuthor = matchesTrackerUser(issue.createdBy, trackerUser);
    const isAssignee = matchesTrackerUser(issue.assignee, trackerUser);
    const isFollower =
      Array.isArray(issue.followers) &&
      issue.followers.some((follower) =>
        matchesTrackerUser(follower, trackerUser),
      );
    return isAuthor || isAssignee || isFollower;
  }

  return true;
}

export function filterAllowedLinks(
  links: readonly RawTrackerLink[],
  allowedReadQueueKeys: ReadonlySet<string>,
): TrackerLinkedIssueRef[] {
  const safe: TrackerLinkedIssueRef[] = [];
  for (const link of links) {
    const rawKey = link.object?.key;
    if (typeof rawKey !== "string") {
      continue;
    }
    const match = ISSUE_KEY_RE.exec(rawKey.trim().toUpperCase());
    if (!match) {
      continue;
    }
    const queueKey = match[1];
    if (!allowedReadQueueKeys.has(queueKey)) {
      continue;
    }
    const issueKey = `${queueKey}-${match[2]}`;
    safe.push({
      key: issueKey,
      queue: queueKey,
      relationship:
        link.direction === "inward"
          ? link.type?.inward || link.type?.id || "related"
          : link.type?.outward || link.type?.id || "related",
      summary:
        typeof link.object?.display === "string"
          ? link.object.display.slice(0, 200)
          : typeof link.object?.summary === "string"
            ? link.object.summary.slice(0, 200)
            : null,
      url: `https://tracker.yandex.ru/${encodeURIComponent(issueKey)}`,
    });
  }
  return safe;
}

export function sanitizeCustomFields(
  customFields: Record<string, unknown> | undefined,
  rule: TrackerQueueRule,
): Record<string, string | number | boolean | string[]> {
  if (!customFields) {
    return {};
  }
  if (typeof customFields !== "object" || Array.isArray(customFields)) {
    throw new EndpointError(
      400,
      "TRACKER_INVALID_CUSTOM_FIELDS",
      "customFields должен быть объектом",
    );
  }
  const allowed = new Set(rule.allowedCustomFields);
  const result: Record<string, string | number | boolean | string[]> = {};
  for (const [key, value] of Object.entries(customFields)) {
    if (RESERVED_TRACKER_FIELDS.has(key) || !allowed.has(key)) {
      throw new EndpointError(
        403,
        "TRACKER_CUSTOM_FIELD_FORBIDDEN",
        `Дополнительное поле «${key}» не разрешено для очереди ${rule.queueKey}`,
      );
    }
    if (
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean"
    ) {
      if (typeof value === "string" && value.length > 1000) {
        throw new EndpointError(
          400,
          "TRACKER_INVALID_CUSTOM_FIELDS",
          `Значение поля «${key}» слишком длинное`,
        );
      }
      result[key] = value;
      continue;
    }
    if (
      Array.isArray(value) &&
      value.length <= 50 &&
      value.every((entry) => typeof entry === "string" && entry.length <= 200)
    ) {
      result[key] = value;
      continue;
    }
    throw new EndpointError(
      400,
      "TRACKER_INVALID_CUSTOM_FIELDS",
      `Недопустимый тип значения для поля «${key}»`,
    );
  }
  return result;
}
