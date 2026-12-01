"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
} from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ConfirmProvider } from "@asmblyr-collaborative/kit/ui/dialog";
import {
  PluginRouterProvider,
  type PluginRouterContext,
  type PluginRouterNavigateOptions,
  type PluginSearchParamsInit,
} from "@asmblyr-collaborative/kit/ui/router";
import {
  ToastProvider,
  type ToastBridge,
  type ToastRecord,
} from "@asmblyr-collaborative/kit/ui/toast";
import { dismissToast, showToast } from "@/components/ui/toast";
import { workspaceHref } from "@/lib/workspace-location";
import { useWorkspace } from "@/components/workspaces/workspace-provider";
import type { PluginStatusTone } from "./plugin-nav-types";

export type { PluginRouterNavigateOptions, PluginSearchParamsInit };

export type HostPluginRouterContext = PluginRouterContext;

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

function toastNodeText(value: unknown): string {
  return typeof value === "string" || typeof value === "number"
    ? String(value).trim()
    : "";
}

function useHostToastBridge(): ToastBridge {
  const idMapRef = useRef(new Map<string, string>());
  return useMemo<ToastBridge>(
    () => ({
      show(record: ToastRecord) {
        const message = [
          toastNodeText(record.title),
          toastNodeText(record.description),
        ]
          .filter(Boolean)
          .join(" — ");
        if (!message) return;
        const variant =
          record.tone === "crit"
            ? "error"
            : record.tone === "ok"
              ? "success"
              : "info";
        const hostId = showToast(message, variant, record.durationMs);
        if (hostId) {
          idMapRef.current.set(record.id, hostId);
        }
      },
      dismiss(id?: string) {
        if (id === undefined) {
          for (const hostId of idMapRef.current.values()) {
            dismissToast(hostId);
          }
          idMapRef.current.clear();
          return;
        }
        const hostId = idMapRef.current.get(id) ?? id;
        idMapRef.current.delete(id);
        dismissToast(hostId);
      },
    }),
    [],
  );
}

/**
 * Provides `@asmblyr-collaborative/kit` toast (bridged to host Toaster) and
 * modal confirm dialogs to all plugin surfaces (pages, record panels, fields).
 */
export function PluginFeedbackProviders({ children }: { children: ReactNode }) {
  const toastBridge = useHostToastBridge();
  return (
    <ToastProvider bridge={toastBridge}>
      <ConfirmProvider>{children}</ConfirmProvider>
    </ToastProvider>
  );
}

/**
 * Listens for `"asmblyr:plugin-toast"` events dispatched by kit `useToast()`
 * outside a provider and forwards them to the host `Toaster` notification surface.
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
      const message = [
        toastNodeText(detail.title),
        toastNodeText(detail.description),
      ]
        .filter(Boolean)
        .join(" — ");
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
    <PluginRouterProvider
      searchParams={searchParams}
      pathname={pathname}
      navigate={navigate}
      linkToCollection={linkToCollection}
      linkToPlugin={linkToPlugin}
    >
      <PluginFeedbackProviders>
        <HostPluginRouter.Provider value={value}>
          {children}
        </HostPluginRouter.Provider>
      </PluginFeedbackProviders>
    </PluginRouterProvider>
  );
}
