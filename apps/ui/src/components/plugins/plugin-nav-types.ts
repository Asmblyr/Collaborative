import type { ComponentType } from "react";
import type {
  PluginPageDefinition,
  PluginPageProps,
} from "@asmblyr-collaborative/kit/ui";

/** Matches `@asmblyr-collaborative/kit/ui` status tone contract. */
export type PluginStatusTone = "neutral" | "ok" | "warn" | "crit" | "info";

/** Matches `@asmblyr-collaborative/kit/ui` badge definition contract. */
export interface PluginPageBadgeDefinition {
  readonly endpoint: string;
  readonly pollIntervalMs?: number;
}

/** Matches `@asmblyr-collaborative/kit/ui` badge response contract. */
export interface PluginPageBadgeResponse {
  readonly count?: number;
  readonly tone?: PluginStatusTone;
  readonly label?: string;
}

/**
 * Extended page metadata compatible with both kit 0.1.0-beta.1 and 0.1.0-beta.2+.
 * All new navigation fields are optional and backwards-compatible.
 */
export interface PluginPageNavMetadata {
  readonly icon?: string;
  readonly group?: string;
  readonly workspace?: string;
  readonly order?: number;
  readonly description?: string;
  readonly badge?: PluginPageBadgeDefinition;
}

export type ExtendedPluginPageDefinition = PluginPageDefinition &
  PluginPageNavMetadata;

/** Build-time extracted serializable metadata for SSR and initial hydration. */
export interface StaticPluginPageMeta extends PluginPageNavMetadata {
  readonly packageName: string;
  readonly namespace: string;
  readonly id: string;
  readonly title: string;
  readonly titleKey?: string;
}

/** Resolved navigation/page entry exposed by `usePluginPages()`. */
export interface ResolvedPluginPage extends PluginPageNavMetadata {
  readonly id: string;
  readonly title: string;
  readonly titleKey?: string;
  readonly namespace: string;
  readonly packageName: string;
  readonly href: string;
  /** Undefined during SSR/pre-chunk hydration when sourced from static metadata. */
  readonly component?: ComponentType<PluginPageProps>;
}
