export declare const extensionNavModes: readonly [
  "switcher",
  "topbar",
  "launcher",
  "sidebar",
];
export type ExtensionNavMode = (typeof extensionNavModes)[number];

export declare const extensionPagePlacements: readonly [
  "default",
  "switcher",
  "topbar",
  "launcher",
  "sidebar",
  "hidden",
];
export type ExtensionPagePlacement = (typeof extensionPagePlacements)[number];

export declare const collectionIconStyles: readonly ["tinted", "mono"];
export type CollectionIconStyle = (typeof collectionIconStyles)[number];

export interface ExtensionPageNavOverride {
  placement?: ExtensionPagePlacement;
  order?: number | null;
  workspaces?: string[];
  label?: string | null;
  icon?: string | null;
}

export interface NavigationSettings {
  extensionMode: ExtensionNavMode;
  iconStyle: CollectionIconStyle;
  extensions: Record<string, ExtensionPageNavOverride>;
  collectionIcons: Record<string, string>;
}

export declare const initialNavigationSettings: NavigationSettings;
