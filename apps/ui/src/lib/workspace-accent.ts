import type { Workspace } from "./workspaces";

export interface WorkspaceAccentStyle {
  readonly id: string;
  /** Solid swatch color for active pills and dots. */
  readonly solid: string;
  /** Subtle tinted tile background (light & dark safe via color-mix). */
  readonly tileBg: string;
  /** Active tile background. */
  readonly activeTileBg: string;
  /** Foreground accent text/icon color. */
  readonly fg: string;
  /** Active ring color. */
  readonly ring: string;
}

const PALETTE: readonly WorkspaceAccentStyle[] = [
  {
    id: "cobalt",
    solid: "#2563eb",
    tileBg: "color-mix(in srgb, #2563eb 13%, transparent)",
    activeTileBg: "color-mix(in srgb, #2563eb 22%, transparent)",
    fg: "#2563eb",
    ring: "color-mix(in srgb, #2563eb 45%, transparent)",
  },
  {
    id: "emerald",
    solid: "#059669",
    tileBg: "color-mix(in srgb, #059669 13%, transparent)",
    activeTileBg: "color-mix(in srgb, #059669 22%, transparent)",
    fg: "#059669",
    ring: "color-mix(in srgb, #059669 45%, transparent)",
  },
  {
    id: "amber",
    solid: "#d97706",
    tileBg: "color-mix(in srgb, #d97706 14%, transparent)",
    activeTileBg: "color-mix(in srgb, #d97706 24%, transparent)",
    fg: "#d97706",
    ring: "color-mix(in srgb, #d97706 45%, transparent)",
  },
  {
    id: "violet",
    solid: "#7c3aed",
    tileBg: "color-mix(in srgb, #7c3aed 13%, transparent)",
    activeTileBg: "color-mix(in srgb, #7c3aed 22%, transparent)",
    fg: "#7c3aed",
    ring: "color-mix(in srgb, #7c3aed 45%, transparent)",
  },
  {
    id: "teal",
    solid: "#0d9488",
    tileBg: "color-mix(in srgb, #0d9488 13%, transparent)",
    activeTileBg: "color-mix(in srgb, #0d9488 22%, transparent)",
    fg: "#0d9488",
    ring: "color-mix(in srgb, #0d9488 45%, transparent)",
  },
  {
    id: "coral",
    solid: "#e11d48",
    tileBg: "color-mix(in srgb, #e11d48 13%, transparent)",
    activeTileBg: "color-mix(in srgb, #e11d48 22%, transparent)",
    fg: "#e11d48",
    ring: "color-mix(in srgb, #e11d48 45%, transparent)",
  },
  {
    id: "sky",
    solid: "#0284c7",
    tileBg: "color-mix(in srgb, #0284c7 13%, transparent)",
    activeTileBg: "color-mix(in srgb, #0284c7 22%, transparent)",
    fg: "#0284c7",
    ring: "color-mix(in srgb, #0284c7 45%, transparent)",
  },
  {
    id: "orange",
    solid: "#ea580c",
    tileBg: "color-mix(in srgb, #ea580c 13%, transparent)",
    activeTileBg: "color-mix(in srgb, #ea580c 22%, transparent)",
    fg: "#ea580c",
    ring: "color-mix(in srgb, #ea580c 45%, transparent)",
  },
] as const;

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

function stableHash(input: string): number {
  let hash = 2166136261;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

function accentFromColor(color: string): WorkspaceAccentStyle {
  return {
    id: color,
    solid: color,
    tileBg: `color-mix(in srgb, ${color} 14%, transparent)`,
    activeTileBg: `color-mix(in srgb, ${color} 22%, transparent)`,
    fg: color,
    ring: `color-mix(in srgb, ${color} 45%, transparent)`,
  };
}

/**
 * Derive a crisp accent style from optional workspace metadata or deterministic palette fallback.
 */
export function workspaceAccent(
  workspace: Pick<Workspace, "id" | "name" | "accent">,
): WorkspaceAccentStyle {
  const raw = workspace.accent?.trim();
  if (raw) {
    const named = PALETTE.find((entry) => entry.id === raw.toLowerCase());
    if (named) {
      return named;
    }
    if (HEX_COLOR.test(raw)) {
      return accentFromColor(raw);
    }
    if (/^--[a-z][a-z0-9-]{0,63}$/.test(raw)) {
      return accentFromColor(`var(${raw})`);
    }
  }
  const seed = workspace.name.trim().toLowerCase() || workspace.id;
  return PALETTE[stableHash(seed) % PALETTE.length];
}

/**
 * Compute a compact 1-2 character uppercase monogram for workspace rail tiles.
 */
export function workspaceMonogram(name: string): string {
  const words = name
    .trim()
    .split(/[\s\-_/.·•&]+/)
    .map((word) => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""))
    .filter(Boolean);
  if (words.length === 0) {
    return "W";
  }
  if (words.length === 1) {
    return words[0].slice(0, 2).toLocaleUpperCase();
  }
  return `${words[0][0] ?? ""}${words[1][0] ?? ""}`.toLocaleUpperCase();
}

function normalizeToken(value: string): string {
  return value
    .trim()
    .toLocaleLowerCase()
    .replace(/[^a-z0-9\p{L}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Returns true if a plugin page's optional `workspace` key/slug matches the given workspace.
 */
export function matchesWorkspace(
  pageWorkspace: string | undefined,
  workspace: Pick<Workspace, "id" | "name" | "slug"> | null | undefined,
): boolean {
  if (!pageWorkspace || !workspace) {
    return false;
  }
  const target = pageWorkspace.trim().toLocaleLowerCase();
  if (!target) {
    return false;
  }
  if (workspace.id.toLocaleLowerCase() === target) {
    return true;
  }
  if (workspace.slug && workspace.slug.trim().toLocaleLowerCase() === target) {
    return true;
  }
  const nameLower = workspace.name.trim().toLocaleLowerCase();
  if (nameLower === target) {
    return true;
  }
  const normalizedTarget = normalizeToken(target);
  if (!normalizedTarget) {
    return false;
  }
  const normalizedName = normalizeToken(workspace.name);
  if (normalizedName === normalizedTarget) {
    return true;
  }
  const tokens = normalizedName.split("-").filter(Boolean);
  return tokens.includes(normalizedTarget);
}

/** Format a plugin namespace like `order_sync` into a readable fallback group title (`Order Sync`). */
export function formatPluginNamespace(namespace: string): string {
  return namespace
    .split(/[_-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toLocaleUpperCase() + part.slice(1))
    .join(" ");
}
