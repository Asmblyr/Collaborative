import {
  EndpointError,
  type ActionContext,
  type EndpointActor,
} from "@asmblyr-collaborative/kit";
import type {
  GetTrackerIssueInput,
  GetTrackerIssueOutput,
  ListTrackerQueuesOutput,
  SearchTrackerIssuesInput,
  SearchTrackerIssuesOutput,
  TrackerQueueRule,
} from "../../shared/types.ts";
import {
  evaluateQueueAccess,
  filterAllowedLinks,
  isIssueAllowedForActor,
  parseIssueKey,
} from "./access.ts";
import type { TrackerUserIdentity, YandexTrackerClient } from "./client.ts";
import {
  readTrackerSettings,
  resolveTrackerRuntime,
  toIssueDetail,
  toIssueSummary,
} from "./config.ts";

function sanitizeSearchText(raw: string): string {
  // Strip Tracker query language operators and quotes to prevent query injection.
  return raw
    .replace(/["'\\():*{}[\]<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
}

function escapeYqlLiteral(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

async function resolveOwnTrackerUser(
  client: YandexTrackerClient,
  actor: EndpointActor,
): Promise<TrackerUserIdentity | null> {
  if (actor.kind !== "user" || !actor.email) {
    return null;
  }
  return client.findUserByEmail(actor.email);
}

export async function listAllowedQueues(
  context: ActionContext,
  options: { mcp?: boolean } = {},
): Promise<ListTrackerQueuesOutput> {
  const { rules } = readTrackerSettings(context);
  const queues = [];
  for (const rule of rules) {
    const access = evaluateQueueAccess(rule, context.actor, {
      mcp: options.mcp,
      callerPlugin: context.callerPlugin,
    });
    if (!access.canRead && !access.canCreate) {
      continue;
    }
    queues.push({
      queueKey: rule.queueKey,
      displayName: rule.displayName || rule.queueKey,
      readScope: rule.readScope,
      canRead: access.canRead,
      canCreate: access.canCreate,
      defaultIssueType: rule.defaultIssueType ?? null,
      defaultPriority: rule.defaultPriority ?? null,
    });
  }
  return { queues };
}

export async function searchAllowedIssues(
  context: ActionContext,
  input: SearchTrackerIssuesInput,
  options: { mcp?: boolean } = {},
): Promise<SearchTrackerIssuesOutput> {
  const runtime = await resolveTrackerRuntime(context);
  const readableRules = runtime.rules.filter(
    (rule) =>
      evaluateQueueAccess(rule, context.actor, {
        mcp: options.mcp,
        callerPlugin: context.callerPlugin,
      }).canRead,
  );

  const page = Math.max(1, Math.min(20, Math.trunc(input.page ?? 1)));
  const limit = Math.max(1, Math.min(50, Math.trunc(input.limit ?? 20)));

  if (!readableRules.length) {
    return { issues: [], page, limit, hasMore: false };
  }

  let selectedRules: TrackerQueueRule[] = readableRules;
  if (input.queue && input.queue.trim()) {
    const requested = input.queue.trim().toUpperCase();
    const matched = readableRules.find((rule) => rule.queueKey === requested);
    if (!matched) {
      throw new EndpointError(
        403,
        "TRACKER_QUEUE_FORBIDDEN",
        `Нет доступа на чтение очереди ${requested}`,
      );
    }
    selectedRules = [matched];
  }

  const needsOwnIdentity = selectedRules.some(
    (rule) => rule.readScope === "own_only",
  );
  const trackerUser = needsOwnIdentity
    ? await resolveOwnTrackerUser(runtime.client, context.actor)
    : null;

  const effectiveRules = selectedRules.filter(
    (rule) => rule.readScope !== "own_only" || trackerUser !== null,
  );
  if (!effectiveRules.length) {
    return { issues: [], page, limit, hasMore: false };
  }

  // Build strict server-generated query without ever accepting raw YQL from callers or LLM.
  const queueClauses: string[] = [];
  const ownUserToken = trackerUser?.login || trackerUser?.id || null;
  for (const rule of effectiveRules) {
    const baseQueue = `Queue: "${escapeYqlLiteral(rule.queueKey)}"`;
    if (rule.readScope === "own_only" && ownUserToken) {
      const escapedUser = escapeYqlLiteral(ownUserToken);
      queueClauses.push(
        `(${baseQueue} AND (Author: "${escapedUser}" OR Assignee: "${escapedUser}" OR Followers: "${escapedUser}"))`,
      );
    } else {
      queueClauses.push(`(${baseQueue})`);
    }
  }

  const predicates: string[] = [`(${queueClauses.join(" OR ")})`];

  if (input.status && input.status.trim()) {
    const safeStatus = sanitizeSearchText(input.status);
    if (safeStatus) {
      predicates.push(`Status: "${escapeYqlLiteral(safeStatus)}"`);
    }
  }
  if (input.assignee && input.assignee.trim()) {
    const safeAssignee = sanitizeSearchText(input.assignee);
    if (safeAssignee) {
      predicates.push(`Assignee: "${escapeYqlLiteral(safeAssignee)}"`);
    }
  }
  if (input.text && input.text.trim()) {
    const safeText = sanitizeSearchText(input.text);
    if (safeText) {
      const escaped = escapeYqlLiteral(safeText);
      predicates.push(`(Summary: ~"${escaped}" OR Description: ~"${escaped}")`);
    }
  }
  if (input.createdViaCollaborative === true && runtime.defaultTag) {
    predicates.push(`Tags: "${escapeYqlLiteral(runtime.defaultTag)}"`);
  }

  const query = `${predicates.join(" AND ")} "Sort By": Updated DESC`;
  const { issues: rawIssues, totalPages } = await runtime.client.searchIssues(
    { query },
    page,
    limit,
  );

  const selectedMap = new Map(
    effectiveRules.map((rule) => [rule.queueKey, rule]),
  );
  const filtered = [];
  for (const raw of rawIssues) {
    const actualQueue =
      typeof raw.queue?.key === "string"
        ? raw.queue.key.trim().toUpperCase()
        : "";
    const rule = selectedMap.get(actualQueue);
    if (!rule) {
      continue;
    }
    if (!isIssueAllowedForActor(raw, rule, trackerUser)) {
      continue;
    }
    filtered.push(toIssueSummary(raw));
  }

  return {
    issues: filtered,
    page,
    limit,
    hasMore:
      totalPages !== null ? page < totalPages : rawIssues.length >= limit,
  };
}

export async function getAllowedIssue(
  context: ActionContext,
  input: GetTrackerIssueInput,
  options: { mcp?: boolean } = {},
): Promise<GetTrackerIssueOutput> {
  const { issueKey, queueKey } = parseIssueKey(input.key);
  const runtime = await resolveTrackerRuntime(context);

  const initialRule = runtime.rulesByKey.get(queueKey);
  if (
    !initialRule ||
    !evaluateQueueAccess(initialRule, context.actor, {
      mcp: options.mcp,
      callerPlugin: context.callerPlugin,
    }).canRead
  ) {
    throw new EndpointError(
      403,
      "TRACKER_QUEUE_FORBIDDEN",
      `Нет доступа на чтение задач очереди ${queueKey}`,
    );
  }

  const readableQueueKeys = new Set(
    runtime.rules
      .filter(
        (rule) =>
          evaluateQueueAccess(rule, context.actor, {
            mcp: options.mcp,
            callerPlugin: context.callerPlugin,
          }).canRead,
      )
      .map((rule) => rule.queueKey),
  );

  const rawIssue = await runtime.client.getIssue(issueKey);
  const actualQueue =
    typeof rawIssue.queue?.key === "string"
      ? rawIssue.queue.key.trim().toUpperCase()
      : "";
  const actualRule = runtime.rulesByKey.get(actualQueue);

  // Post-fetch Confused Deputy check: moved issues (e.g. DEV-1 -> EXEC-9) must never leak.
  if (!actualRule || !readableQueueKeys.has(actualQueue)) {
    throw new EndpointError(
      404,
      "TRACKER_NOT_FOUND",
      "Задача не найдена или недоступна",
    );
  }

  const needsUser =
    actualRule.readScope === "own_only" ||
    (Array.isArray(rawIssue.access) && rawIssue.access.length > 0);
  const trackerUser = needsUser
    ? await resolveOwnTrackerUser(runtime.client, context.actor)
    : null;

  if (!isIssueAllowedForActor(rawIssue, actualRule, trackerUser)) {
    throw new EndpointError(
      404,
      "TRACKER_NOT_FOUND",
      "Задача не найдена или недоступна",
    );
  }

  const rawLinks = await runtime.client.getIssueLinks(rawIssue.key || issueKey);
  const safeLinks = filterAllowedLinks(rawLinks, readableQueueKeys);

  return {
    issue: toIssueDetail(rawIssue, safeLinks),
  };
}
