import type { ItemFilterGroup } from "@asmblyr-collaborative/contracts";

export type WikiSpaceVisibility = "authenticated" | "restricted";
export type WikiPageStatus = "draft" | "published" | "archived";
export type WikiCalloutTone = "info" | "warn" | "ok" | "crit";
export type WikiKpiTone = "neutral" | "info" | "ok" | "warn" | "crit";

export interface WikiSpaceSummary {
  id: string;
  slug: string;
  title: string;
  description: string;
  icon: string;
  visibility: WikiSpaceVisibility;
  readPolicyIds: string[];
  editPolicyIds: string[];
  archived: boolean;
  canEdit: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface WikiPageTreeNode {
  id: string;
  spaceId: string;
  parentId: string | null;
  slug: string;
  title: string;
  status: WikiPageStatus;
  position: number;
  version: number;
  authorId: string | null;
  updatedByName: string | null;
  updatedAt: string;
}

export interface WikiPageBreadcrumb {
  id: string;
  slug: string;
  title: string;
}

export interface WikiPageDetail extends WikiPageTreeNode {
  contentMd: string;
  authorName: string | null;
  createdAt: string;
  canEdit: boolean;
  breadcrumbs: WikiPageBreadcrumb[];
}

export interface WikiRevisionSummary {
  id: string;
  pageId: string;
  version: number;
  title: string;
  status: WikiPageStatus;
  contentMd: string;
  summary: string;
  authorId: string | null;
  authorName: string | null;
  createdAt: string;
}

export interface WikiSearchHit {
  pageId: string;
  spaceId: string;
  spaceSlug: string;
  spaceTitle: string;
  slug: string;
  title: string;
  status: WikiPageStatus;
  snippet: string;
  updatedAt: string;
}

export interface WikiTableBlockConfig {
  title?: string;
  collection: string;
  fields?: string[];
  sort?: string;
  direction?: "asc" | "desc";
  limit?: number;
  filter?: ItemFilterGroup | null;
}

export interface WikiKpiBlockConfig {
  title: string;
  subtitle?: string;
  collection: string;
  tone?: WikiKpiTone;
  filter?: ItemFilterGroup | null;
}

export type WikiBlockQueryRequest =
  | { kind: "table"; config: WikiTableBlockConfig }
  | { kind: "kpi"; config: WikiKpiBlockConfig };

export type WikiBlockQueryResponse =
  | {
      kind: "table";
      collection: string;
      total: string;
      rows: Record<string, unknown>[];
      labels: Record<string, string>;
      fields: string[];
    }
  | {
      kind: "kpi";
      collection: string;
      total: string;
    };

export interface WikiTiptapMark {
  type: string;
  attrs?: Record<string, unknown>;
}

export interface WikiTiptapNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: WikiTiptapNode[];
  marks?: WikiTiptapMark[];
  text?: string;
}
