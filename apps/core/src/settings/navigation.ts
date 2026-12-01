import {
  collectionIconStyles,
  extensionNavModes,
  extensionPagePlacements,
  initialNavigationSettings,
  type CollectionIconStyle,
  type ExtensionNavMode,
  type ExtensionPageNavOverride,
  type ExtensionPagePlacement,
  type NavigationSettings,
} from "@asmblyr-collaborative/contracts";
import { AuthInputError } from "../auth/validation.js";
import { objectInput } from "../shared/input.js";

const EXTENSION_HREF_PATTERN =
  /^\/extensions\/[a-z][a-z0-9_-]{0,63}\/[a-z][a-z0-9-]{0,63}$/;
const COLLECTION_NAME_PATTERN = /^[a-zA-Z_][a-zA-Z0-9_-]{0,63}$/;
const ICON_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
const MAX_EXTENSION_OVERRIDES = 200;
const MAX_COLLECTION_ICONS = 500;
const MAX_WORKSPACES_PER_EXTENSION = 50;
const MAX_LABEL_LENGTH = 120;

function hasControlChars(value: string): boolean {
  return /[\u0000-\u001f\u007f]/.test(value);
}

function parseExtensionOverride(raw: unknown): ExtensionPageNavOverride {
  const body = objectInput(raw, [
    "placement",
    "order",
    "workspaces",
    "label",
    "icon",
  ]);
  const entry: ExtensionPageNavOverride = {};

  if (body.placement !== undefined) {
    if (
      typeof body.placement !== "string" ||
      !extensionPagePlacements.includes(
        body.placement as ExtensionPagePlacement,
      )
    ) {
      throw new AuthInputError("Invalid extension placement");
    }
    if (body.placement !== "default") {
      entry.placement = body.placement as ExtensionPagePlacement;
    }
  }

  if (body.order !== undefined && body.order !== null) {
    if (
      typeof body.order !== "number" ||
      !Number.isInteger(body.order) ||
      body.order < -9999 ||
      body.order > 9999
    ) {
      throw new AuthInputError("Invalid extension order");
    }
    entry.order = body.order;
  }

  if (body.workspaces !== undefined) {
    if (
      !Array.isArray(body.workspaces) ||
      body.workspaces.length > MAX_WORKSPACES_PER_EXTENSION
    ) {
      throw new AuthInputError("Invalid extension workspaces");
    }
    const clean: string[] = [];
    for (const item of body.workspaces) {
      if (
        typeof item !== "string" ||
        !item.trim() ||
        item.length > 120 ||
        hasControlChars(item)
      ) {
        throw new AuthInputError("Invalid workspace identifier");
      }
      const trimmed = item.trim();
      if (!clean.includes(trimmed)) {
        clean.push(trimmed);
      }
    }
    if (clean.length > 0) {
      entry.workspaces = clean;
    }
  }

  if (body.label !== undefined && body.label !== null) {
    if (
      typeof body.label !== "string" ||
      body.label.length > MAX_LABEL_LENGTH ||
      hasControlChars(body.label)
    ) {
      throw new AuthInputError("Invalid extension label");
    }
    const trimmed = body.label.trim();
    if (trimmed) {
      entry.label = trimmed;
    }
  }

  if (body.icon !== undefined && body.icon !== null) {
    if (typeof body.icon !== "string") {
      throw new AuthInputError("Invalid extension icon");
    }
    const trimmed = body.icon.trim();
    if (trimmed) {
      if (!ICON_NAME_PATTERN.test(trimmed)) {
        throw new AuthInputError("Invalid extension icon name");
      }
      entry.icon = trimmed;
    }
  }

  return entry;
}

export function parseNavigationSettings(value: unknown): NavigationSettings {
  const body = objectInput(value, [
    "extensionMode",
    "iconStyle",
    "extensions",
    "collectionIcons",
  ]);

  const extensionMode =
    body.extensionMode === undefined
      ? initialNavigationSettings.extensionMode
      : body.extensionMode;
  if (
    typeof extensionMode !== "string" ||
    !extensionNavModes.includes(extensionMode as ExtensionNavMode)
  ) {
    throw new AuthInputError("Invalid extension navigation mode");
  }

  const iconStyle =
    body.iconStyle === undefined
      ? initialNavigationSettings.iconStyle
      : body.iconStyle;
  if (
    typeof iconStyle !== "string" ||
    !collectionIconStyles.includes(iconStyle as CollectionIconStyle)
  ) {
    throw new AuthInputError("Invalid collection icon style");
  }

  const extensions: Record<string, ExtensionPageNavOverride> = {};
  if (body.extensions !== undefined) {
    if (
      !body.extensions ||
      typeof body.extensions !== "object" ||
      Array.isArray(body.extensions)
    ) {
      throw new AuthInputError("Expected extensions map");
    }
    const entries = Object.entries(body.extensions as Record<string, unknown>);
    if (entries.length > MAX_EXTENSION_OVERRIDES) {
      throw new AuthInputError("Too many extension navigation overrides");
    }
    for (const [href, raw] of entries) {
      if (!EXTENSION_HREF_PATTERN.test(href)) {
        throw new AuthInputError(`Invalid extension href: ${href}`);
      }
      const parsed = parseExtensionOverride(raw);
      if (Object.keys(parsed).length > 0) {
        extensions[href] = parsed;
      }
    }
  }

  const collectionIcons: Record<string, string> = {};
  if (body.collectionIcons !== undefined) {
    if (
      !body.collectionIcons ||
      typeof body.collectionIcons !== "object" ||
      Array.isArray(body.collectionIcons)
    ) {
      throw new AuthInputError("Expected collectionIcons map");
    }
    const entries = Object.entries(
      body.collectionIcons as Record<string, unknown>,
    );
    if (entries.length > MAX_COLLECTION_ICONS) {
      throw new AuthInputError("Too many collection icon overrides");
    }
    for (const [collectionName, rawIcon] of entries) {
      if (!COLLECTION_NAME_PATTERN.test(collectionName)) {
        throw new AuthInputError(`Invalid collection name: ${collectionName}`);
      }
      if (rawIcon === null || rawIcon === "") {
        continue;
      }
      if (typeof rawIcon !== "string" || !ICON_NAME_PATTERN.test(rawIcon)) {
        throw new AuthInputError(`Invalid icon for ${collectionName}`);
      }
      collectionIcons[collectionName] = rawIcon;
    }
  }

  return {
    extensionMode: extensionMode as ExtensionNavMode,
    iconStyle: iconStyle as CollectionIconStyle,
    extensions,
    collectionIcons,
  };
}

export function normalizeStoredNavigationSettings(
  stored: unknown,
): NavigationSettings {
  if (!stored || typeof stored !== "object" || Array.isArray(stored)) {
    return {
      ...initialNavigationSettings,
      extensions: {},
      collectionIcons: {},
    };
  }
  try {
    return parseNavigationSettings(stored);
  } catch {
    return {
      ...initialNavigationSettings,
      extensions: {},
      collectionIcons: {},
    };
  }
}
