"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  type ReactNode,
} from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { showToast } from "@/components/ui/toast";
import { workspaceHref } from "@/lib/workspace-location";
import { useWorkspace } from "@/components/workspaces/workspace-provider";
import type { PluginStatusTone } from "./plugin-nav-types";

/**
 * Local host adapter matching `@asmblyr-collaborative/kit/ui/router` (0.1.0-beta.2).
 *
 * Integration note for `@collab-integrator`: once `feat/collab-sdk-kit` is merged,
 * wrap `{children}` here with `PluginRouterProvider` from `@asmblyr-collaborative/kit/ui/router`,
 * `ToastProvider` from `@asmblyr-collaborative/kit/ui/toast` (bridged to `showToast`/`dismissToast`),
 * and `ConfirmProvider` from `@asmblyr-collaborative/kit/ui/dialog`.
 */

export interface PluginRouterNavigateOptions {
  replace?: boolean;
  scroll?: boolean;
}

export type PluginSearchParamsInit =
  | URLSearchParams
  | Record<
      string,
      string | number | boolean | null | undefined | readonly string[]
    >;

export interface HostPluginRouterContext {
  readonly searchParams: URLSearchParams;
  setSearchParams(
    next:
      | PluginSearchParamsInit
      | ((current: URLSearchParams) => PluginSearchParamsInit),
    options?: PluginRouterNavigateOptions,
  ): void;
  navigate(href: string, options?: PluginRouterNavigateOptions): void;
  linkToCollection(collection: string, itemId?: string | number): string;
  linkToPlugin(
    pluginId: string,
    pageId?: string,
    params?: PluginSearchParamsInit,
  ): string;
}

const DEFAULT_PRESERVE_PARAMS = ["workspace"] as const;

export function mergePluginSearchParams(
  current: URLSearchParams,
  init: PluginSearchParamsInit,
  preserveParams: readonly string[] = DEFAULT_PRESERVE_PARAMS,
): URLSearchParams {
  let next: URLSearchParams;
  if (init instanceof URLSearchParams) {
    next = new URLSearchParams(init.toString());
  } else {
    next = new URLSearchParams(current.toString());
    for (const [key, value] of Object.entries(init)) {
      next.delete(key);
      if (value === null || value === undefined) {
        continue;
      }
      if (Array.isArray(value)) {
        for (const entry of value) {
          next.append(key, String(entry));
        }
      } else {
        next.set(key, String(value));
      }
    }
  }
  for (const key of preserveParams) {
    if (!next.has(key) && current.has(key)) {
      const value = current.get(key);
      if (value !== null) {
        next.set(key, value);
      }
    }
  }
  return next;
}

export function buildPluginCollectionHref(
  collection: string,
  itemId?: string | number,
  workspaceId?: string | null,
  currentSearchParams?: URLSearchParams,
): string {
  const base =
    itemId !== undefined && itemId !== ""
      ? `/items/${encodeURIComponent(collection)}/${encodeURIComponent(String(itemId))}`
      : `/items/${encodeURIComponent(collection)}`;
  const activeWs =
    workspaceId ??
    (currentSearchParams?.get("workspace") &&
    currentSearchParams.get("workspace") !== "all"
      ? currentSearchParams.get("workspace")
      : null);
  return workspaceHref(base, activeWs);
}

export function buildPluginPageHref(
  pluginId: string,
  pageId?: string,
  params?: PluginSearchParamsInit,
  workspaceId?: string | null,
  currentSearchParams?: URLSearchParams,
): string {
  const path = pageId
    ? `/extensions/${encodeURIComponent(pluginId)}/${encodeURIComponent(pageId)}`
    : `/extensions/${encodeURIComponent(pluginId)}`;
  const search = new URLSearchParams();
  if (params instanceof URLSearchParams) {
    for (const [key, value] of params.entries()) {
      search.append(key, value);
    }
  } else if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value === null || value === undefined) continue;
      if (Array.isArray(value)) {
        for (const entry of value) search.append(key, String(entry));
      } else {
        search.set(key, String(value));
      }
    }
  }
  const query = search.toString();
  const target = query ? `${path}?${query}` : path;
  const activeWs =
    workspaceId ??
    (currentSearchParams?.get("workspace") &&
    currentSearchParams.get("workspace") !== "all"
      ? currentSearchParams.get("workspace")
      : null);
  return workspaceHref(target, activeWs);
}

const HostPluginRouter = createContext<HostPluginRouterContext | null>(null);

export function useHostPluginRouter(): HostPluginRouterContext | null {
  return useContext(HostPluginRouter);
}

/**
 * Listens for `"asmblyr:plugin-toast"` events dispatched by kit `useToast()`
 * and forwards them to the host `Toaster` notification surface.
 */
export function PluginToastEventBridge() {
  useEffect(() => {
    const handler = (event: Event) => {
      const custom = event as CustomEvent<{
        title?: unknown;
        description?: unknown;
        tone?: PluginStatusTone;
        durationMs?: number;
      }>;
      const detail = custom.detail;
      if (!detail || typeof detail !== "object") return;
      const message = String(detail.title ?? detail.description ?? "").trim();
      if (!message) return;
      event.preventDefault();
      const variant =
        detail.tone === "crit"
          ? "error"
          : detail.tone === "ok"
            ? "success"
            : "info";
      showToast(message, variant, detail.durationMs);
    };
    window.addEventListener("asmblyr:plugin-toast", handler);
    return () => window.removeEventListener("asmblyr:plugin-toast", handler);
  }, []);
  return null;
}

export function PluginHostRouterProvider({
  children,
}: {
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const nextSearchParams = useSearchParams();
  const workspace = useWorkspace();
  const searchString = nextSearchParams.toString();
  const searchParams = useMemo(
    () => new URLSearchParams(searchString),
    [searchString],
  );
  const workspaceId = workspace?.active?.id ?? null;

  const navigate = useCallback(
    (href: string, options?: PluginRouterNavigateOptions) => {
      const target = href.startsWith("/")
        ? workspaceHref(href, workspaceId)
        : href;
      if (options?.replace) {
        router.replace(target, { scroll: options.scroll ?? false });
      } else {
        router.push(target, { scroll: options?.scroll });
      }
    },
    [router, workspaceId],
  );

  const setSearchParams = useCallback(
    (
      next:
        | PluginSearchParamsInit
        | ((current: URLSearchParams) => PluginSearchParamsInit),
      options?: PluginRouterNavigateOptions,
    ) => {
      const current = new URLSearchParams(searchString);
      const resolvedInit = typeof next === "function" ? next(current) : next;
      const merged = mergePluginSearchParams(
        current,
        resolvedInit,
        DEFAULT_PRESERVE_PARAMS,
      );
      const query = merged.toString();
      const target = query ? `${pathname}?${query}` : pathname;
      const replace = options?.replace ?? true;
      if (replace) {
        router.replace(target, { scroll: options?.scroll ?? false });
      } else {
        router.push(target, { scroll: options?.scroll ?? false });
      }
    },
    [pathname, router, searchString],
  );

  const linkToCollection = useCallback(
    (collection: string, itemId?: string | number) =>
      buildPluginCollectionHref(collection, itemId, workspaceId, searchParams),
    [workspaceId, searchParams],
  );

  const linkToPlugin = useCallback(
    (pluginId: string, pageId?: string, params?: PluginSearchParamsInit) =>
      buildPluginPageHref(pluginId, pageId, params, workspaceId, searchParams),
    [workspaceId, searchParams],
  );

  const value = useMemo<HostPluginRouterContext>(
    () => ({
      searchParams,
      setSearchParams,
      navigate,
      linkToCollection,
      linkToPlugin,
    }),
    [searchParams, setSearchParams, navigate, linkToCollection, linkToPlugin],
  );

  return (
    <HostPluginRouter.Provider value={value}>
      <PluginToastEventBridge />
      {children}
    </HostPluginRouter.Provider>
  );
}
