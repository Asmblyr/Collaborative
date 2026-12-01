"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useSyncExternalStore,
  type AnchorHTMLAttributes,
  type MouseEvent,
  type ReactNode,
} from "react";

export interface PluginRouterNavigateOptions {
  /** Replace the current history entry instead of pushing a new one. */
  replace?: boolean;
  /** Scroll to the top after navigation. Hosts decide the default. */
  scroll?: boolean;
}

export type PluginSearchParamValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | readonly string[];

/**
 * `URLSearchParams` replaces all non-preserved parameters.
 * A record is a patch: `null`/`undefined` deletes a key, arrays repeat it.
 */
export type PluginSearchParamsInit =
  | URLSearchParams
  | Readonly<Record<string, PluginSearchParamValue>>;

export interface PluginRouterContext {
  /** Current query string of the plugin page. Treat as read-only. */
  readonly searchParams: URLSearchParams;
  /** Updates the query string of the current page. Replaces history by default. */
  setSearchParams(
    next:
      | PluginSearchParamsInit
      | ((current: URLSearchParams) => PluginSearchParamsInit),
    options?: PluginRouterNavigateOptions,
  ): void;
  /** Client-side navigation to a same-origin path. */
  navigate(href: string, options?: PluginRouterNavigateOptions): void;
  /** Href of a collection list or a single record, keeping workspace context. */
  linkToCollection(collection: string, itemId?: string | number): string;
  /** Href of a plugin page, keeping workspace context. */
  linkToPlugin(
    pluginId: string,
    pageId?: string,
    params?: PluginSearchParamsInit,
  ): string;
}

export const DEFAULT_PRESERVED_PARAMS: readonly string[] = ["workspace"];

const encode = (segment: string | number) =>
  encodeURIComponent(String(segment));

function applyParams(
  target: URLSearchParams,
  params: PluginSearchParamsInit | undefined,
): void {
  if (!params) return;
  if (params instanceof URLSearchParams) {
    for (const key of new Set(params.keys())) {
      target.delete(key);
      for (const value of params.getAll(key)) target.append(key, value);
    }
    return;
  }
  for (const [key, value] of Object.entries(params)) {
    target.delete(key);
    if (value === null || value === undefined) continue;
    if (Array.isArray(value)) {
      for (const entry of value) target.append(key, String(entry));
    } else {
      target.set(key, String(value));
    }
  }
}

function preservedFrom(
  current: URLSearchParams | undefined,
  keys: readonly string[],
): URLSearchParams {
  const result = new URLSearchParams();
  if (!current) return result;
  for (const key of keys) {
    for (const value of current.getAll(key)) result.append(key, value);
  }
  return result;
}

function withQuery(path: string, query: URLSearchParams): string {
  const search = query.toString();
  return search ? `${path}?${search}` : path;
}

/** Builds `/items/<collection>[/<id>]`, carrying preserved query parameters. */
export function collectionHref(
  collection: string,
  itemId?: string | number,
  preserved?: URLSearchParams,
): string {
  const path =
    itemId === undefined || itemId === ""
      ? `/items/${encode(collection)}`
      : `/items/${encode(collection)}/${encode(itemId)}`;
  return withQuery(path, new URLSearchParams(preserved));
}

/** Builds `/extensions/<namespace>[/<page>]`, carrying preserved query parameters. */
export function pluginHref(
  pluginId: string,
  pageId?: string,
  params?: PluginSearchParamsInit,
  preserved?: URLSearchParams,
): string {
  const path = pageId
    ? `/extensions/${encode(pluginId)}/${encode(pageId)}`
    : `/extensions/${encode(pluginId)}`;
  const query = new URLSearchParams(preserved);
  applyParams(query, params);
  return withQuery(path, query);
}

function nextSearch(
  current: URLSearchParams,
  next:
    | PluginSearchParamsInit
    | ((current: URLSearchParams) => PluginSearchParamsInit),
  preserve: readonly string[],
): URLSearchParams {
  const value =
    typeof next === "function" ? next(new URLSearchParams(current)) : next;
  if (value instanceof URLSearchParams) {
    const result = new URLSearchParams(value);
    for (const key of preserve) {
      if (!result.has(key)) {
        for (const entry of current.getAll(key)) result.append(key, entry);
      }
    }
    return result;
  }
  const result = new URLSearchParams(current);
  applyParams(result, value);
  return result;
}

function isSameOriginPath(href: string): boolean {
  return href.startsWith("/") && !href.startsWith("//") && !href.includes("\\");
}

// Browser fallback used outside a host provider (previews, tests, older hosts).
const LOCATION_EVENT = "asmblyr:plugin-location";

function subscribeLocation(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  window.addEventListener("popstate", onChange);
  window.addEventListener(LOCATION_EVENT, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(LOCATION_EVENT, onChange);
  };
}

const readSearch = () =>
  typeof window === "undefined" ? "" : window.location.search;
const readServerSearch = () => "";

function browserNavigate(
  href: string,
  options?: PluginRouterNavigateOptions,
): void {
  if (typeof window === "undefined") return;
  const target = new URL(href, window.location.href);
  if (target.origin !== window.location.origin) {
    window.location.assign(target.href);
    return;
  }
  if (target.pathname !== window.location.pathname) {
    if (options?.replace) window.location.replace(target.href);
    else window.location.assign(target.href);
    return;
  }
  const url = `${target.pathname}${target.search}${target.hash}`;
  if (options?.replace)
    window.history.replaceState(window.history.state, "", url);
  else window.history.pushState(window.history.state, "", url);
  if (options?.scroll) window.scrollTo(0, 0);
  window.dispatchEvent(new Event(LOCATION_EVENT));
}

interface RouterConfig {
  searchParams: URLSearchParams;
  pathname: string | undefined;
  navigate(href: string, options?: PluginRouterNavigateOptions): void;
  preserve: readonly string[];
  linkToCollection?: PluginRouterContext["linkToCollection"];
  linkToPlugin?: PluginRouterContext["linkToPlugin"];
}

function createRouter(config: RouterConfig): PluginRouterContext {
  const { searchParams, preserve } = config;
  const preserved = () => preservedFrom(searchParams, preserve);
  const currentPath = () =>
    config.pathname ??
    (typeof window === "undefined" ? "" : window.location.pathname);
  return {
    searchParams,
    setSearchParams(next, options) {
      const query = nextSearch(searchParams, next, preserve);
      config.navigate(withQuery(currentPath(), query), {
        replace: options?.replace ?? true,
        scroll: options?.scroll ?? false,
      });
    },
    navigate(href, options) {
      config.navigate(href, options);
    },
    linkToCollection:
      config.linkToCollection ??
      ((collection, itemId) => collectionHref(collection, itemId, preserved())),
    linkToPlugin:
      config.linkToPlugin ??
      ((pluginId, pageId, params) =>
        pluginHref(pluginId, pageId, params, preserved())),
  };
}

const RouterContext = createContext<PluginRouterContext | null>(null);

export interface PluginRouterProviderProps {
  children?: ReactNode;
  /** Current query parameters, e.g. Next.js `useSearchParams()`. */
  searchParams?: URLSearchParams;
  /** Current pathname, e.g. Next.js `usePathname()`. */
  pathname?: string;
  /** Host navigation, e.g. Next.js `router.push`/`router.replace`. */
  navigate?(href: string, options?: PluginRouterNavigateOptions): void;
  /** Query parameters carried into every built link. Defaults to `["workspace"]`. */
  preserveParams?: readonly string[];
  linkToCollection?: PluginRouterContext["linkToCollection"];
  linkToPlugin?: PluginRouterContext["linkToPlugin"];
}

export function PluginRouterProvider({
  children,
  searchParams,
  pathname,
  navigate,
  preserveParams = DEFAULT_PRESERVED_PARAMS,
  linkToCollection,
  linkToPlugin,
}: PluginRouterProviderProps) {
  const browserSearch = useSyncExternalStore(
    subscribeLocation,
    readSearch,
    readServerSearch,
  );
  const searchKey = searchParams?.toString() ?? browserSearch;
  const preserveKey = preserveParams.join("\u0000");
  const value = useMemo(
    () =>
      createRouter({
        searchParams: new URLSearchParams(searchKey),
        pathname,
        navigate: navigate ?? browserNavigate,
        preserve: preserveKey ? preserveKey.split("\u0000") : [],
        linkToCollection,
        linkToPlugin,
      }),
    [
      searchKey,
      pathname,
      navigate,
      preserveKey,
      linkToCollection,
      linkToPlugin,
    ],
  );
  return (
    <RouterContext.Provider value={value}>{children}</RouterContext.Provider>
  );
}

/** Host routing for plugin pages. Falls back to browser history outside a provider. */
export function usePluginRouter(): PluginRouterContext {
  const provided = useContext(RouterContext);
  const search = useSyncExternalStore(
    subscribeLocation,
    readSearch,
    readServerSearch,
  );
  const fallback = useMemo(
    () =>
      createRouter({
        searchParams: new URLSearchParams(search),
        pathname: undefined,
        navigate: browserNavigate,
        preserve: DEFAULT_PRESERVED_PARAMS,
      }),
    [search],
  );
  return provided ?? fallback;
}

export interface PluginLinkProps
  extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> {
  href: string;
  replace?: boolean;
  scroll?: boolean;
}

/** Anchor that uses host client-side navigation for plain left clicks. */
export function PluginLink({
  href,
  replace,
  scroll,
  onClick,
  target,
  ...props
}: PluginLinkProps) {
  const router = usePluginRouter();
  const handleClick = useCallback(
    (event: MouseEvent<HTMLAnchorElement>) => {
      onClick?.(event);
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        (target && target !== "_self") ||
        !isSameOriginPath(href)
      )
        return;
      event.preventDefault();
      router.navigate(href, { replace, scroll });
    },
    [href, onClick, replace, router, scroll, target],
  );
  return (
    <a
      data-slot="plugin-link"
      href={href}
      target={target}
      onClick={handleClick}
      {...props}
    />
  );
}
