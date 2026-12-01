import type { ResolvedPluginPage } from "./plugin-nav-types";
import type { Workspace } from "@/lib/workspaces";
import {
  formatPluginNamespace,
  matchesWorkspace,
} from "@/lib/workspace-accent";

export interface PluginNavGroup {
  readonly key: string;
  readonly label: string | null;
  readonly order: number;
  readonly pages: readonly ResolvedPluginPage[];
}

export interface PluginNavPartition {
  /** Primary groups rendered directly in the Apps section. */
  readonly primary: readonly PluginNavGroup[];
  /** Secondary pages (e.g. belonging to other workspaces) tucked under a compact disclosure. */
  readonly secondary: readonly ResolvedPluginPage[];
}

function sortPages(pages: readonly ResolvedPluginPage[]): ResolvedPluginPage[] {
  return [...pages].sort((a, b) => {
    const orderDiff = (a.order ?? 1000) - (b.order ?? 1000);
    if (orderDiff !== 0) return orderDiff;
    return a.title.localeCompare(b.title);
  });
}

function buildGroups(
  pages: readonly ResolvedPluginPage[],
  forceGroupHeaders: boolean,
): PluginNavGroup[] {
  if (pages.length === 0) {
    return [];
  }
  const sorted = sortPages(pages);
  const buckets = new Map<
    string,
    { label: string; minOrder: number; pages: ResolvedPluginPage[] }
  >();

  let hasExplicitGroup = false;
  for (const page of sorted) {
    if (page.group?.trim()) {
      hasExplicitGroup = true;
    }
    const label = page.group?.trim() || formatPluginNamespace(page.namespace);
    const key = label.toLocaleLowerCase();
    const existing = buckets.get(key);
    const pageOrder = page.order ?? 1000;
    if (existing) {
      existing.pages.push(page);
      existing.minOrder = Math.min(existing.minOrder, pageOrder);
    } else {
      buckets.set(key, {
        label,
        minOrder: pageOrder,
        pages: [page],
      });
    }
  }

  const showHeaders = forceGroupHeaders || hasExplicitGroup || buckets.size > 1;

  return [...buckets.entries()]
    .sort((a, b) => {
      const orderDiff = a[1].minOrder - b[1].minOrder;
      if (orderDiff !== 0) return orderDiff;
      return a[1].label.localeCompare(b[1].label);
    })
    .map(([key, bucket]) => ({
      key,
      label: showHeaders ? bucket.label : null,
      order: bucket.minOrder,
      pages: bucket.pages,
    }));
}

/**
 * Partition and group plugin pages for the contextual sidebar:
 * - In "All" mode: group cleanly by `group` (or plugin namespace when multiple plugins exist).
 * - In a selected Workspace: prioritize workspace-matched apps, tucking unscoped/other apps cleanly.
 */
export function partitionPluginPages(
  pages: readonly ResolvedPluginPage[],
  activeWorkspace: Pick<Workspace, "id" | "name" | "slug"> | null | undefined,
): PluginNavPartition {
  if (pages.length === 0) {
    return { primary: [], secondary: [] };
  }

  if (!activeWorkspace) {
    return {
      primary: buildGroups(pages, false),
      secondary: [],
    };
  }

  const matched: ResolvedPluginPage[] = [];
  const unscoped: ResolvedPluginPage[] = [];
  const other: ResolvedPluginPage[] = [];

  for (const page of pages) {
    if (matchesWorkspace(page.workspace, activeWorkspace)) {
      matched.push(page);
    } else if (!page.workspace) {
      unscoped.push(page);
    } else {
      other.push(page);
    }
  }

  if (matched.length > 0) {
    return {
      primary: buildGroups(matched, false),
      secondary: sortPages([...unscoped, ...other]),
    };
  }

  if (unscoped.length > 0) {
    return {
      primary: buildGroups(unscoped, false),
      secondary: sortPages(other),
    };
  }

  return {
    primary: [],
    secondary: sortPages(other),
  };
}
