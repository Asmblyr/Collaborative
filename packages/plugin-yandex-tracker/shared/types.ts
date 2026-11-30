export type TrackerOrgType = "cloud" | "yandex360";
export type TrackerAuthMode = "yc_service_account" | "oauth";
export type TrackerReadScope = "none" | "own_only" | "queue";

export interface TrackerQueueRule {
  queueKey: string;
  displayName?: string;
  enabled: boolean;
  readScope: TrackerReadScope;
  readPolicyIds: string[];
  createPolicyIds: string[];
  excludeTags: string[];
  allowMcpRead: boolean;
  allowPluginCreate: boolean;
  allowedCustomFields: string[];
  defaultIssueType?: string;
  defaultPriority?: string;
  appendActorFooter: boolean;
}

export interface TrackerQueueSummary {
  queueKey: string;
  displayName: string;
  readScope: TrackerReadScope;
  canRead: boolean;
  canCreate: boolean;
  defaultIssueType: string | null;
  defaultPriority: string | null;
}

export interface ListTrackerQueuesOutput {
  queues: TrackerQueueSummary[];
}

export interface TrackerIssueSummary {
  key: string;
  id: string;
  queue: string;
  summary: string;
  status: string;
  statusKey: string;
  priority: string | null;
  type: string | null;
  assignee: string | null;
  createdBy: string | null;
  tags: string[];
  createdAt: string | null;
  updatedAt: string | null;
  url: string;
}

export interface TrackerLinkedIssueRef {
  key: string;
  queue: string;
  relationship: string;
  summary: string | null;
  url: string;
}

export interface TrackerIssueDetail extends TrackerIssueSummary {
  description: string | null;
  links: TrackerLinkedIssueRef[];
}

export interface SearchTrackerIssuesInput {
  /** Optional queue key (must be in caller's allowed read queues). */
  queue: string | null;
  /** Optional free-text substring search. */
  text: string | null;
  /** Optional status key or display name filter (e.g. "open", "inProgress"). */
  status: string | null;
  /** Optional assignee login/display filter. */
  assignee: string | null;
  /** When true, return only issues tagged with the Collaborative default tag. */
  createdViaCollaborative: boolean | null;
  /** Page size (1-50, defaults to 20). */
  limit: number | null;
  /** 1-based page number (defaults to 1). */
  page: number | null;
}

export interface SearchTrackerIssuesOutput {
  issues: TrackerIssueSummary[];
  page: number;
  limit: number;
  hasMore: boolean;
}

export interface GetTrackerIssueInput {
  /** Issue key such as "DEV-123". */
  key: string;
}

export interface GetTrackerIssueOutput {
  issue: TrackerIssueDetail;
}

export interface CreateTrackerIssueInput {
  queue: string;
  summary: string;
  description?: string;
  type?: string;
  priority?: string;
  tags?: string[];
  uniqueKey?: string;
  sourceRecord?: {
    collection: string;
    itemId: string;
  };
  customFields?: Record<string, string | number | boolean | string[]>;
  metadata?: Record<string, unknown>;
}

export interface TrackerIssueLinkRecord {
  id: string;
  issueKey: string;
  issueId: string;
  queueKey: string;
  issueUrl: string;
  summary: string;
  createdById: string | null;
  createdByKind: string | null;
  createdByName: string | null;
  sourcePlugin: string;
  sourceCollection: string | null;
  sourceItemId: string | null;
  uniqueKey: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface CreateTrackerIssueOutput {
  created: boolean;
  issue: TrackerIssueSummary;
  link: TrackerIssueLinkRecord;
}

export interface RemoteTrackerQueue {
  key: string;
  name: string;
  description: string | null;
  defaultType: string | null;
  defaultPriority: string | null;
}

export interface TrackerConnectionTestResult {
  ok: boolean;
  accountDisplay: string | null;
  orgType: TrackerOrgType;
  orgId: string;
  authMode: TrackerAuthMode;
  remoteQueueCount: number;
  configuredQueueCount: number;
  unscopedQueueCount: number;
  warning: string | null;
}
