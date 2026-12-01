"use client";

import { useEffect, useMemo, useState } from "react";
import type {
  PluginPageBadgeResponse,
  PluginStatusTone,
  ResolvedPluginPage,
} from "./plugin-nav-types";
import { pluginRequest } from "./request";

const DEFAULT_POLL_MS = 60_000;
const MIN_POLL_MS = 10_000;
const VALID_TONES = new Set<PluginStatusTone>([
  "neutral",
  "ok",
  "warn",
  "crit",
  "info",
]);

const TONE_PRIORITY: Record<PluginStatusTone, number> = {
  crit: 4,
  warn: 3,
  info: 2,
  ok: 1,
  neutral: 0,
};

export function normalizeBadgeResponse(
  raw: unknown,
): PluginPageBadgeResponse | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const count =
    typeof obj.count === "number" && Number.isFinite(obj.count) && obj.count > 0
      ? Math.floor(obj.count)
      : undefined;
  const label =
    typeof obj.label === "string" && obj.label.trim()
      ? obj.label.trim().slice(0, 24)
      : undefined;
  if (count === undefined && label === undefined) {
    return null;
  }
  const tone =
    typeof obj.tone === "string" &&
    VALID_TONES.has(obj.tone as PluginStatusTone)
      ? (obj.tone as PluginStatusTone)
      : "info";
  return { count, label, tone };
}

export function aggregateWorkspaceBadge(
  badges: readonly (PluginPageBadgeResponse | null | undefined)[],
): PluginPageBadgeResponse | null {
  let total = 0;
  let topTone: PluginStatusTone = "neutral";
  let hasAny = false;
  for (const badge of badges) {
    if (!badge) continue;
    const count = badge.count ?? 0;
    if (count <= 0 && !badge.label) continue;
    hasAny = true;
    total += count;
    const tone = badge.tone ?? "info";
    if (TONE_PRIORITY[tone] > TONE_PRIORITY[topTone]) {
      topTone = tone;
    }
  }
  if (!hasAny) {
    return null;
  }
  return {
    count: total > 0 ? total : undefined,
    tone: topTone,
  };
}

/**
 * Lightweight, visibility-aware badge polling for plugin pages declaring `badge.endpoint`.
 * Failures are silently ignored so plugin health issues never disrupt host navigation.
 */
export function usePluginPageBadges(
  pages: readonly ResolvedPluginPage[],
): Record<string, PluginPageBadgeResponse> {
  const targets = useMemo(
    () =>
      pages
        .filter((page) => Boolean(page.badge?.endpoint))
        .map((page) => ({
          href: page.href,
          namespace: page.namespace,
          endpoint: page.badge!.endpoint,
          intervalMs: Math.max(
            MIN_POLL_MS,
            page.badge?.pollIntervalMs ?? DEFAULT_POLL_MS,
          ),
        })),
    [pages],
  );
  const targetsKey = useMemo(() => JSON.stringify(targets), [targets]);
  const [badges, setBadges] = useState<Record<string, PluginPageBadgeResponse>>(
    {},
  );

  useEffect(() => {
    const parsed: typeof targets = JSON.parse(targetsKey);
    if (parsed.length === 0) {
      return;
    }

    let disposed = false;
    const timers: number[] = [];
    const controllers = new Set<AbortController>();

    async function pollOne(entry: (typeof parsed)[number]) {
      if (disposed || document.visibilityState === "hidden") {
        return;
      }
      const controller = new AbortController();
      controllers.add(controller);
      try {
        const request = pluginRequest(entry.namespace);
        const raw = await request<unknown>(entry.endpoint, {
          method: "GET",
          signal: controller.signal,
        });
        if (disposed) return;
        const normalized = normalizeBadgeResponse(raw);
        setBadges((previous) => {
          const current = previous[entry.href];
          if (!normalized) {
            if (!(entry.href in previous)) return previous;
            const next = { ...previous };
            delete next[entry.href];
            return next;
          }
          if (
            current &&
            current.count === normalized.count &&
            current.tone === normalized.tone &&
            current.label === normalized.label
          ) {
            return previous;
          }
          return { ...previous, [entry.href]: normalized };
        });
      } catch {
        // Ignore transient or unauthorized badge errors cleanly.
      } finally {
        controllers.delete(controller);
      }
    }

    for (const entry of parsed) {
      void pollOne(entry);
      const timer = window.setInterval(() => {
        void pollOne(entry);
      }, entry.intervalMs);
      timers.push(timer);
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        for (const entry of parsed) {
          void pollOne(entry);
        }
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", onVisibilityChange);
      for (const timer of timers) {
        window.clearInterval(timer);
      }
      for (const controller of controllers) {
        controller.abort();
      }
    };
  }, [targetsKey]);

  return badges;
}

export function badgeToneClasses(tone: PluginStatusTone = "info"): string {
  switch (tone) {
    case "crit":
      return "bg-[var(--status-crit-bg,color-mix(in_srgb,var(--destructive)_15%,transparent))] text-[var(--status-crit-fg,var(--destructive))] border-[var(--status-crit-border,color-mix(in_srgb,var(--destructive)_30%,transparent))]";
    case "warn":
      return "bg-[var(--status-warn-bg,color-mix(in_srgb,#f59e0b_15%,transparent))] text-[var(--status-warn-fg,#b45309)] dark:text-[var(--status-warn-fg,#fcd34d)] border-[var(--status-warn-border,color-mix(in_srgb,#f59e0b_30%,transparent))]";
    case "ok":
      return "bg-[var(--status-ok-bg,color-mix(in_srgb,#10b981_15%,transparent))] text-[var(--status-ok-fg,#047857)] dark:text-[var(--status-ok-fg,#6ee7b7)] border-[var(--status-ok-border,color-mix(in_srgb,#10b981_30%,transparent))]";
    case "info":
      return "bg-[var(--status-info-bg,color-mix(in_srgb,#0284c7_15%,transparent))] text-[var(--status-info-fg,#0369a1)] dark:text-[var(--status-info-fg,#7dd3fc)] border-[var(--status-info-border,color-mix(in_srgb,#0284c7_30%,transparent))]";
    default:
      return "bg-muted text-muted-foreground border-border";
  }
}

export function badgeDotClasses(tone: PluginStatusTone = "info"): string {
  switch (tone) {
    case "crit":
      return "bg-[var(--status-crit,var(--destructive))]";
    case "warn":
      return "bg-[var(--status-warn,#f59e0b)]";
    case "ok":
      return "bg-[var(--status-ok,#10b981)]";
    case "info":
      return "bg-[var(--status-info,#0284c7)]";
    default:
      return "bg-muted-foreground";
  }
}
