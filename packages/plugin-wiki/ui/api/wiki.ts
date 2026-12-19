import type { PluginRequest } from "@asmblyr-collaborative/kit/ui";
import type {
  WikiBlockQueryRequest,
  WikiBlockQueryResponse,
  WikiPageDetail,
  WikiPageStatus,
  WikiPageTreeNode,
  WikiRevisionSummary,
  WikiSearchHit,
  WikiSpaceSummary,
  WikiSpaceVisibility,
} from "../../shared/types.ts";

export interface WikiCollectionFieldMeta {
  name: string;
  type: string;
  presentation?: {
    label?: string;
    sensitive?: boolean;
  };
}

export interface WikiCollectionMeta {
  name: string;
  displayName: string;
  primaryKey: string;
  fields: WikiCollectionFieldMeta[];
}

export interface WikiPolicyOption {
  id: string;
  name: string;
}

export async function listWikiSpaces(
  request: PluginRequest,
): Promise<{ spaces: WikiSpaceSummary[]; canCreateSpace: boolean }> {
  const response = await request<{
    data: { spaces: WikiSpaceSummary[]; canCreateSpace: boolean };
  }>("/spaces");
  return response.data;
}

export async function createWikiSpace(
  request: PluginRequest,
  input: {
    title: string;
    slug?: string;
    description?: string;
    icon?: string;
    visibility: WikiSpaceVisibility;
    readPolicyIds: string[];
    editPolicyIds: string[];
  },
): Promise<WikiSpaceSummary> {
  const response = await request<{ data: WikiSpaceSummary }>("/spaces", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return response.data;
}

export async function updateWikiSpace(
  request: PluginRequest,
  id: string,
  input: Partial<{
    title: string;
    slug: string;
    description: string;
    icon: string;
    visibility: WikiSpaceVisibility;
    readPolicyIds: string[];
    editPolicyIds: string[];
    archived: boolean;
  }>,
): Promise<WikiSpaceSummary> {
  const response = await request<{ data: WikiSpaceSummary }>(
    `/spaces/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
  );
  return response.data;
}

export async function deleteWikiSpace(
  request: PluginRequest,
  id: string,
): Promise<void> {
  await request(`/spaces/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function fetchWikiTree(
  request: PluginRequest,
  spaceId: string,
): Promise<WikiPageTreeNode[]> {
  const query = new URLSearchParams({ spaceId });
  const response = await request<{ data: WikiPageTreeNode[] }>(
    `/tree?${query.toString()}`,
  );
  return response.data;
}

export async function fetchWikiPage(
  request: PluginRequest,
  pageId: string,
): Promise<WikiPageDetail> {
  const response = await request<{ data: WikiPageDetail }>(
    `/pages/${encodeURIComponent(pageId)}`,
  );
  return response.data;
}

export async function createWikiPage(
  request: PluginRequest,
  input: {
    spaceId: string;
    parentId?: string | null;
    title?: string;
    contentMd?: string;
    status?: WikiPageStatus;
  },
): Promise<WikiPageDetail> {
  const response = await request<{ data: WikiPageDetail }>("/pages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return response.data;
}

export async function updateWikiPage(
  request: PluginRequest,
  pageId: string,
  input: {
    title?: string;
    slug?: string;
    status?: WikiPageStatus;
    contentMd?: string;
    parentId?: string | null;
    position?: number;
    expectedVersion?: number;
    summary?: string;
  },
): Promise<WikiPageDetail> {
  const response = await request<{ data: WikiPageDetail }>(
    `/pages/${encodeURIComponent(pageId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
  );
  return response.data;
}

export async function deleteWikiPage(
  request: PluginRequest,
  pageId: string,
): Promise<void> {
  await request(`/pages/${encodeURIComponent(pageId)}`, { method: "DELETE" });
}

export async function fetchWikiRevisions(
  request: PluginRequest,
  pageId: string,
): Promise<WikiRevisionSummary[]> {
  const response = await request<{ data: WikiRevisionSummary[] }>(
    `/pages/${encodeURIComponent(pageId)}/revisions`,
  );
  return response.data;
}

export async function restoreWikiRevision(
  request: PluginRequest,
  pageId: string,
  revisionId: string,
): Promise<WikiPageDetail> {
  const response = await request<{ data: WikiPageDetail }>(
    `/pages/${encodeURIComponent(pageId)}/restore`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ revisionId }),
    },
  );
  return response.data;
}

export async function searchWikiPages(
  request: PluginRequest,
  q: string,
  spaceId?: string,
): Promise<WikiSearchHit[]> {
  const query = new URLSearchParams({ q });
  if (spaceId) {
    query.set("spaceId", spaceId);
  }
  const response = await request<{ data: WikiSearchHit[] }>(
    `/search?${query.toString()}`,
  );
  return response.data;
}

export async function queryWikiBlockData(
  request: PluginRequest,
  payload: WikiBlockQueryRequest,
): Promise<WikiBlockQueryResponse> {
  const response = await request<{ data: WikiBlockQueryResponse }>(
    "/blocks/query",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
  );
  return response.data;
}

export async function fetchReadableCollections(): Promise<
  WikiCollectionMeta[]
> {
  try {
    const response = await fetch("/api/collections", {
      credentials: "same-origin",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!response.ok) {
      return [];
    }
    const payload = (await response.json().catch(() => null)) as {
      data?: Array<{
        name: string;
        displayName?: string;
        primaryKey?: { name?: string };
        fields?: WikiCollectionFieldMeta[];
        access?: { read?: string[] | null };
      }>;
    } | null;
    const list = payload?.data;
    if (!Array.isArray(list)) {
      return [];
    }
    return list
      .filter((col) => {
        if (!col?.name) {
          return false;
        }
        const lower = col.name.toLowerCase();
        if (lower.startsWith("plugin_") || lower.startsWith("asmblyr_")) {
          return false;
        }
        return Boolean(col.access?.read);
      })
      .map((col) => ({
        name: col.name,
        displayName: col.displayName || col.name,
        primaryKey: col.primaryKey?.name || "id",
        fields: (col.fields ?? []).filter(
          (field) => !field.presentation?.sensitive,
        ),
      }));
  } catch {
    return [];
  }
}

export async function fetchCollaborativePolicies(): Promise<
  WikiPolicyOption[]
> {
  try {
    const response = await fetch("/api/policies", {
      credentials: "same-origin",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!response.ok) {
      return [];
    }
    const payload = (await response.json().catch(() => null)) as {
      data?: Array<{ id: string; name: string }>;
    } | null;
    return Array.isArray(payload?.data) ? payload.data : [];
  } catch {
    return [];
  }
}
