import type {
  ExtensionNavMode,
  ExtensionPagePlacement,
  NavigationSettings,
} from "@asmblyr-collaborative/contracts";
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

export type EffectiveExtensionPlacement = Exclude<
  ExtensionPagePlacement,
  "default"
>;

export interface ConfiguredPluginPage extends ResolvedPluginPage {
  readonly originalTitle: string;
  readonly originalIcon?: string;
  readonly effectivePlacement: EffectiveExtensionPlacement;
  readonly matchesActiveWorkspace: boolean;
  readonly configuredWorkspaces: readonly string[];
}

export interface ResolvedPluginNavigation {
  readonly mode: ExtensionNavMode;
  /** All pages with admin label/icon/order overrides applied (including hidden — for ⌘K and admin settings). */
  readonly all: readonly ConfiguredPluginPage[];
  /** Non-hidden pages matching the active workspace (or all workspaces when none selected). */
  readonly visible: readonly ConfiguredPluginPage[];
  readonly switcher: readonly ConfiguredPluginPage[];
  readonly topbar: readonly ConfiguredPluginPage[];
  readonly launcher: readonly ConfiguredPluginPage[];
  readonly sidebar: readonly ConfiguredPluginPage[];
  readonly hidden: readonly ConfiguredPluginPage[];
}

function sortPages<T extends Pick<ResolvedPluginPage, "order" | "title">>(
  pages: readonly T[],
): T[] {
  return [...pages].sort((a, b) => {
    const orderDiff = (a.order ?? 1000) - (b.order ?? 1000);
    if (orderDiff !== 0) return orderDiff;
    return a.title.localeCompare(b.title);
  });
}

function resolveEffectivePlacement(
  page: ResolvedPluginPage,
  overridePlacement: ExtensionPagePlacement | undefined,
  globalMode: ExtensionNavMode,
): EffectiveExtensionPlacement {
  if (overridePlacement && overridePlacement !== "default") {
    return overridePlacement;
  }
  if (page.placement && page.placement !== "auto") {
    return page.placement;
  }
  return globalMode;
}

function matchesWorkspaceScope(
  configuredWorkspaces: readonly string[],
  pluginWorkspace: string | undefined,
  activeWorkspace: Pick<Workspace, "id" | "name" | "slug"> | null | undefined,
): boolean {
  if (!activeWorkspace) {
    return true;
  }
  if (configuredWorkspaces.length > 0) {
    return configuredWorkspaces.some((key) =>
      matchesWorkspace(key, activeWorkspace),
    );
  }
  if (pluginWorkspace) {
    return matchesWorkspace(pluginWorkspace, activeWorkspace);
  }
  return true;
}

/**
 * Resolve extension pages against instance NavigationSettings and active workspace.
 * Applies admin label/icon/order/workspace/placement overrides cleanly.
 */
export function resolvePluginNavigation(
  pages: readonly ResolvedPluginPage[],
  settings: NavigationSettings,
  activeWorkspace: Pick<Workspace, "id" | "name" | "slug"> | null | undefined,
): ResolvedPluginNavigation {
  const configured = sortPages(
    pages.map((page): ConfiguredPluginPage => {
      const override = settings.extensions[page.href];
      const configuredWorkspaces = override?.workspaces ?? [];
      const effectivePlacement = resolveEffectivePlacement(
        page,
        override?.placement,
        settings.extensionMode,
      );
      const title = override?.label?.trim() || page.title;
      const icon = override?.icon?.trim() || page.icon;
      const order =
        override?.order !== undefined && override.order !== null
          ? override.order
          : page.order;
      return {
        ...page,
        originalTitle: page.title,
        originalIcon: page.icon,
        title,
        icon,
        order,
        effectivePlacement,
        configuredWorkspaces,
        matchesActiveWorkspace: matchesWorkspaceScope(
          configuredWorkspaces,
          page.workspace,
          activeWorkspace,
        ),
      };
    }),
  );

  const visible = configured.filter(
    (page) =>
      page.effectivePlacement !== "hidden" && page.matchesActiveWorkspace,
  );
  const hidden = configured.filter(
    (page) => page.effectivePlacement === "hidden",
  );

  return {
    mode: settings.extensionMode,
    all: configured,
    visible,
    switcher: visible.filter((p) => p.effectivePlacement === "switcher"),
    topbar: visible.filter((p) => p.effectivePlacement === "topbar"),
    launcher: visible.filter((p) => p.effectivePlacement === "launcher"),
    sidebar: visible.filter((p) => p.effectivePlacement === "sidebar"),
    hidden,
  };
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
