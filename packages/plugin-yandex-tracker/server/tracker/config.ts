import {
  EndpointError,
  useSettings,
  type ActionContext,
  type AsmblyrContext,
} from "@asmblyr-collaborative/kit";
import type {
  TrackerAuthMode,
  TrackerIssueDetail,
  TrackerIssueLinkRecord,
  TrackerIssueSummary,
  TrackerLinkedIssueRef,
  TrackerOrgType,
  TrackerQueueRule,
} from "../../shared/types.ts";
import trackerSettings from "../settings.ts";
import { parseQueueRules } from "./access.ts";
import { YandexTrackerClient, type RawTrackerIssue } from "./client.ts";

export interface ResolvedTrackerRuntime {
  orgType: TrackerOrgType;
  orgId: string;
  authMode: TrackerAuthMode;
  defaultTag: string;
  rules: TrackerQueueRule[];
  rulesByKey: Map<string, TrackerQueueRule>;
  client: YandexTrackerClient;
}

export function readTrackerSettings(
  context: Pick<AsmblyrContext | ActionContext, "settings">,
) {
  const values = useSettings(context, trackerSettings);
  const orgType: TrackerOrgType =
    values.orgType === "yandex360" ? "yandex360" : "cloud";
  const authMode: TrackerAuthMode =
    values.authMode === "oauth" ? "oauth" : "yc_service_account";
  const orgId = values.orgId.trim();
  const defaultTag = values.defaultTag.trim();
  const rules = parseQueueRules(values.queueRules);
  const rulesByKey = new Map(rules.map((rule) => [rule.queueKey, rule]));
  return { orgType, orgId, authMode, defaultTag, rules, rulesByKey };
}

export async function resolveTrackerRuntime(
  context: Pick<AsmblyrContext | ActionContext, "settings" | "secrets"> & {
    signal?: AbortSignal;
  },
): Promise<ResolvedTrackerRuntime> {
  const settings = readTrackerSettings(context);
  const credential = (await context.secrets?.get("credentials")) ?? "";
  if (!settings.orgId || !credential.trim()) {
    throw new EndpointError(
      503,
      "TRACKER_NOT_CONFIGURED",
      "Интеграция с Яндекс Трекером не настроена администратором",
    );
  }
  const client = new YandexTrackerClient({
    orgType: settings.orgType,
    orgId: settings.orgId,
    authMode: settings.authMode,
    credential,
    signal: context.signal,
  });
  return { ...settings, client };
}

export function toIssueSummary(issue: RawTrackerIssue): TrackerIssueSummary {
  const key =
    typeof issue.key === "string" ? issue.key.trim().toUpperCase() : "";
  const queue =
    typeof issue.queue?.key === "string"
      ? issue.queue.key.trim().toUpperCase()
      : key.split("-")[0] || "";
  return {
    key,
    id: typeof issue.id === "string" ? issue.id : key,
    queue,
    summary:
      typeof issue.summary === "string" ? issue.summary.slice(0, 300) : "",
    status: issue.status?.display || issue.status?.key || "unknown",
    statusKey: issue.status?.key || "unknown",
    priority: issue.priority?.display || issue.priority?.key || null,
    type: issue.type?.display || issue.type?.key || null,
    assignee: issue.assignee?.display || issue.assignee?.login || null,
    createdBy: issue.createdBy?.display || issue.createdBy?.login || null,
    tags: Array.isArray(issue.tags)
      ? issue.tags.filter((tag): tag is string => typeof tag === "string")
      : [],
    createdAt: typeof issue.createdAt === "string" ? issue.createdAt : null,
    updatedAt: typeof issue.updatedAt === "string" ? issue.updatedAt : null,
    url: `https://tracker.yandex.ru/${encodeURIComponent(key)}`,
  };
}

export function toIssueDetail(
  issue: RawTrackerIssue,
  links: TrackerLinkedIssueRef[],
): TrackerIssueDetail {
  return {
    ...toIssueSummary(issue),
    description:
      typeof issue.description === "string"
        ? issue.description.slice(0, 8000)
        : null,
    links,
  };
}

export function toIssueLinkRecord(
  row: Record<string, unknown>,
): TrackerIssueLinkRecord {
  return {
    id: String(row.id ?? ""),
    issueKey: String(row.issue_key ?? ""),
    issueId: String(row.issue_id ?? ""),
    queueKey: String(row.queue_key ?? ""),
    issueUrl: String(row.issue_url ?? ""),
    summary: String(row.summary ?? ""),
    createdById:
      typeof row.created_by_id === "string" ? row.created_by_id : null,
    createdByKind:
      typeof row.created_by_kind === "string" ? row.created_by_kind : null,
    createdByName:
      typeof row.created_by_name === "string" ? row.created_by_name : null,
    sourcePlugin: String(row.source_plugin ?? "direct"),
    sourceCollection:
      typeof row.source_collection === "string" ? row.source_collection : null,
    sourceItemId:
      typeof row.source_item_id === "string" ? row.source_item_id : null,
    uniqueKey: typeof row.unique_key === "string" ? row.unique_key : null,
    metadata:
      row.metadata &&
      typeof row.metadata === "object" &&
      !Array.isArray(row.metadata)
        ? (row.metadata as Record<string, unknown>)
        : null,
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : String(row.created_at ?? ""),
  };
}
