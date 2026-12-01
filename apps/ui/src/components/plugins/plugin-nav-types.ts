import type { ComponentType } from "react";
import type {
  PluginPageBadgeDefinition,
  PluginPageBadgeResponse,
  PluginPageDefinition,
  PluginPageProps,
  PluginStatusTone,
} from "@asmblyr-collaborative/kit/ui";

export type {
  PluginStatusTone,
  PluginPageBadgeDefinition,
  PluginPageBadgeResponse,
};

/**
 * Navigation metadata fields supported on {@link PluginPageDefinition}.
 * All fields are optional and backwards-compatible with kit 0.1.0-beta.1+.
 */
export type PluginPageNavMetadata = Pick<
  PluginPageDefinition,
  | "icon"
  | "group"
  | "workspace"
  | "placement"
  | "order"
  | "description"
  | "badge"
>;

export type ExtendedPluginPageDefinition = PluginPageDefinition;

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
