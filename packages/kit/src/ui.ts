import type { ComponentType } from "react";
import type { PluginPreparedAction } from "@asmblyr-collaborative/contracts";
import type { TranslationCatalogs } from "@asmblyr-collaborative/contracts";
import type { FieldInterfaceDefinition } from "./field-interface.js";
export type {
  FieldInterfaceDefinition,
  FieldEditorProps,
  FieldDisplayProps,
  FieldInterfaceSettingsProps,
} from "./field-interface.js";

/** Same-origin authenticated proxy. Paths are relative to the plugin's HTTP namespace. */
export interface PluginRequest {
  <T>(path: string, init?: RequestInit): Promise<T>;
}

export interface RecordPanelProps {
  record: { collection: string; id: string; displayName: string };
  /** Same-origin authenticated proxy. Paths are relative to this plugin's HTTP namespace. */
  request: PluginRequest;
  /** True while this tab is visible. Mounted inactive panels retain their drafts. */
  active?: boolean;
  /** Optional entity within this panel, e.g. a comment addressed by an inbox link. */
  targetId?: string;
  /** Include panel drafts and requests in the editor's unsaved-change/busy protection. */
  onStateChange(state: { dirty: boolean; busy: boolean }): void;
}

export interface RecordPanelDefinition {
  id: string;
  title: string;
  titleKey?: string;
  component: ComponentType<RecordPanelProps>;
  supports?(record: RecordPanelProps["record"]): boolean;
}

export interface UiPluginDefinition {
  translations?: TranslationCatalogs;
  fieldInterfaces?: readonly FieldInterfaceDefinition[];
  recordPanels?: readonly RecordPanelDefinition[];
  pages?: readonly PluginPageDefinition[];
}

export interface PluginPageProps {
  request: PluginRequest;
  preparedAction?: PluginPreparedAction;
  onStateChange(state: { dirty: boolean; busy: boolean }): void;
}

/** Semantic status tones shared by badges, toasts and navigation counters. */
export type PluginStatusTone = "neutral" | "ok" | "warn" | "crit" | "info";

/** Lightweight navigation counter polled by the host. */
export interface PluginPageBadgeDefinition {
  /**
   * GET path relative to this plugin's HTTP namespace, e.g. `"/alerts/count"`.
   * Responds with {@link PluginPageBadgeResponse}.
   */
  readonly endpoint: string;
  /** Polling interval; hosts clamp it to a sensible minimum. Defaults to host policy. */
  readonly pollIntervalMs?: number;
}

/** Expected JSON body of a {@link PluginPageBadgeDefinition.endpoint}. */
export interface PluginPageBadgeResponse {
  /** Zero or a missing count hides the badge. */
  readonly count?: number;
  readonly tone?: PluginStatusTone;
  /** Optional accessible label, e.g. "3 open incidents". */
  readonly label?: string;
}

export type PluginPagePlacementHint =
  | "auto"
  | "switcher"
  | "topbar"
  | "launcher"
  | "sidebar"
  | "hidden";

export interface PluginPageDefinition {
  /** Unique within this plugin; forms /extensions/<namespace>/<id>. */
  id: string;
  title: string;
  titleKey?: string;
  component: ComponentType<PluginPageProps>;
  /** Lucide icon name in PascalCase, e.g. `"Activity"` or `"ShieldAlert"`. Hosts fall back to a generic icon. */
  icon?: string;
  /** Navigation group key or label. Pages without a group are grouped by plugin. */
  group?: string;
  /** Workspace key or slug this page belongs to; hosts may highlight or filter by it. */
  workspace?: string;
  /** Suggested host navigation placement; instance admins may override it in navigation settings. */
  placement?: PluginPagePlacementHint;
  /** Ascending sort order inside a group; pages without an order follow ordered ones. */
  order?: number;
  /** Short summary for launchers, command palettes and tooltips. */
  description?: string;
  /** Optional counter displayed next to the navigation entry. */
  badge?: PluginPageBadgeDefinition;
}

/** Browser-only entry point: does not import H3, Node or server plugin code. */
export function defineUiPlugin(
  definition: UiPluginDefinition,
): UiPluginDefinition {
  for (const entries of [
    definition.pages ?? [],
    definition.recordPanels ?? [],
    definition.fieldInterfaces ?? [],
  ]) {
    const ids = new Set<string>();
    for (const entry of entries) {
      if (!/^[a-z][a-z0-9-]*$/.test(entry.id) || !entry.title.trim()) {
        throw new Error("Plugin UI entries require a URL-safe id and a title");
      }
      if (ids.has(entry.id)) {
        throw new Error(`Duplicate plugin UI entry: ${entry.id}`);
      }
      ids.add(entry.id);
    }
  }
  for (const field of definition.fieldInterfaces ?? []) {
    if (field.id.length > 64) {
      throw new Error("Field interface IDs must not exceed 64 characters");
    }
    if (!field.types.length || field.types.some((type) => type !== "text")) {
      throw new Error("Field interfaces currently support text storage only");
    }
  }
  for (const page of definition.pages ?? []) validatePageMetadata(page);
  return definition;
}

const optionalText = (value: unknown, max: number) =>
  value === undefined ||
  (typeof value === "string" && value.trim() !== "" && value.length <= max);

function validatePageMetadata(page: PluginPageDefinition): void {
  const fail = (field: string) => {
    throw new Error(`Invalid plugin page ${page.id}: ${field}`);
  };
  if (
    page.icon !== undefined &&
    (typeof page.icon !== "string" ||
      !/^[A-Za-z][A-Za-z0-9]{0,63}$/.test(page.icon))
  )
    fail("icon must be a Lucide icon name");
  if (!optionalText(page.group, 64)) fail("group");
  if (!optionalText(page.workspace, 128)) fail("workspace");
  if (
    page.placement !== undefined &&
    !["auto", "switcher", "topbar", "launcher", "sidebar", "hidden"].includes(
      page.placement,
    )
  )
    fail("placement");
  if (!optionalText(page.description, 500)) fail("description");
  if (
    page.order !== undefined &&
    (typeof page.order !== "number" || !Number.isFinite(page.order))
  )
    fail("order must be a finite number");
  if (page.badge !== undefined) {
    const { endpoint, pollIntervalMs } = page.badge ?? {};
    if (
      typeof endpoint !== "string" ||
      !endpoint.startsWith("/") ||
      endpoint.startsWith("//") ||
      endpoint.includes("\\")
    )
      fail("badge.endpoint must be a plugin-relative path");
    if (
      pollIntervalMs !== undefined &&
      (typeof pollIntervalMs !== "number" ||
        !Number.isFinite(pollIntervalMs) ||
        pollIntervalMs <= 0)
    )
      fail("badge.pollIntervalMs must be a positive number");
  }
}
