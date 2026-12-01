"use client";

import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type {
  TranslationsResult,
  TranslationCatalogs,
} from "@asmblyr-collaborative/contracts";
import { uiPluginModules } from "@/generated/plugin-ui";
import { staticPluginPages } from "@/generated/plugin-nav-meta";
import {
  createUiPluginLoader,
  watchUiPlugins,
  type UiPluginLoadResult,
} from "./registry-loader";
import { PluginRegistryContext } from "./registry-context";
import type {
  ExtendedPluginPageDefinition,
  ResolvedPluginPage,
  StaticPluginPageMeta,
} from "./plugin-nav-types";
import {
  TranslationProvider,
  useTranslations,
} from "@asmblyr-collaborative/kit/ui/i18n";
import { coreTranslations } from "@asmblyr-collaborative/contracts/translations";
import { useAppearance } from "@/components/settings/appearance-provider";

const loader = createUiPluginLoader(uiPluginModules);

export function mergeResolvedPluginPages(
  plugins: readonly {
    packageName: string;
    namespace: string;
    definition: { pages?: readonly ExtendedPluginPageDefinition[] };
  }[],
  staticPages: readonly StaticPluginPageMeta[],
  translate: (
    catalog: string,
    key: string | undefined,
    fallback: string,
  ) => string,
): ResolvedPluginPage[] {
  const loadedPackages = new Set(plugins.map((plugin) => plugin.packageName));
  const resolved: ResolvedPluginPage[] = [];

  for (const plugin of plugins) {
    for (const page of (plugin.definition.pages ??
      []) as readonly ExtendedPluginPageDefinition[]) {
      resolved.push({
        id: page.id,
        title: translate(
          `plugin.${plugin.namespace}`,
          page.titleKey,
          page.title,
        ),
        titleKey: page.titleKey,
        namespace: plugin.namespace,
        packageName: plugin.packageName,
        href: `/extensions/${plugin.namespace}/${page.id}`,
        component: page.component,
        icon: page.icon,
        group: page.group,
        workspace: page.workspace,
        placement: page.placement,
        order: page.order,
        description: page.description,
        badge: page.badge,
      });
    }
  }

  for (const page of staticPages) {
    if (loadedPackages.has(page.packageName)) {
      continue;
    }
    resolved.push({
      id: page.id,
      title: translate(`plugin.${page.namespace}`, page.titleKey, page.title),
      titleKey: page.titleKey,
      namespace: page.namespace,
      packageName: page.packageName,
      href: `/extensions/${page.namespace}/${page.id}`,
      icon: page.icon,
      group: page.group,
      workspace: page.workspace,
      placement: page.placement,
      order: page.order,
      description: page.description,
      badge: page.badge,
    });
  }

  return resolved.sort((a, b) => {
    const orderDiff = (a.order ?? 1000) - (b.order ?? 1000);
    if (orderDiff !== 0) return orderDiff;
    return a.title.localeCompare(b.title);
  });
}

export function PluginRegistryProvider({
  enabled,
  pluginsLoaded = true,
  children,
}: {
  enabled: readonly string[];
  /** False if SSR failed transiently to query Core `/extensions`; enables automatic client recovery. */
  pluginsLoaded?: boolean;
  children?: ReactNode;
}) {
  const [recoveredEnabled, setRecoveredEnabled] = useState<string[] | null>(
    null,
  );
  const effectiveEnabled = recoveredEnabled ?? enabled;
  const enabledKey = JSON.stringify([...new Set(effectiveEnabled)].sort());
  const enabledList = useMemo<string[]>(
    () => JSON.parse(enabledKey),
    [enabledKey],
  );
  const enabledNames = useMemo(
    () => new Set<string>(enabledList),
    [enabledList],
  );

  // Recover automatically on client mount if initial SSR `/extensions` request failed transiently.
  useEffect(() => {
    if (pluginsLoaded || enabled.length > 0) {
      return;
    }
    const controller = new AbortController();
    void fetch("/api/extensions", {
      cache: "no-store",
      credentials: "same-origin",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) return;
        const body = (await response.json()) as { data?: { name: string }[] };
        if (!controller.signal.aborted && Array.isArray(body.data)) {
          setRecoveredEnabled(body.data.map((entry) => entry.name));
        }
      })
      .catch(() => {
        /* Keep shell usable while Core is unavailable. */
      });
    return () => controller.abort();
  }, [pluginsLoaded, enabled.length]);

  const [snapshot, setSnapshot] = useState<UiPluginLoadResult>(() =>
    loader.peek(enabledList),
  );
  const [settledKey, setSettledKey] = useState<string | null>(null);
  const [retryRevision, setRetryRevision] = useState(0);
  const retry = useCallback(() => setRetryRevision((value) => value + 1), []);
  const requestKey = `${enabledKey}:${retryRevision}`;

  useEffect(() => {
    return watchUiPlugins(loader, enabledList, (result) => {
      setSnapshot(result);
      setSettledKey(requestKey);
    });
  }, [enabledList, requestKey]);

  const plugins = useMemo(
    () =>
      snapshot.plugins.filter((plugin) => enabledNames.has(plugin.packageName)),
    [snapshot.plugins, enabledNames],
  );
  const enabledStaticPages = useMemo(
    () =>
      staticPluginPages.filter((page) => enabledNames.has(page.packageName)),
    [enabledNames],
  );
  const pending = enabledNames.size > 0 && settledKey !== requestKey;
  const failedNamespaces = useMemo(
    () =>
      snapshot.failed
        .filter((entry) => enabledNames.has(entry.packageName))
        .map((entry) => entry.namespace),
    [snapshot.failed, enabledNames],
  );
  const registry = useMemo(
    () => ({
      plugins,
      staticPages: enabledStaticPages,
      pending,
      failedNamespaces,
      retry,
    }),
    [plugins, enabledStaticPages, pending, failedNamespaces, retry],
  );
  const { locale } = useAppearance();
  const [remote, setRemote] = useState<{
    locale: typeof locale;
    catalogs: Record<string, TranslationCatalogs>;
  } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/translations?locale=${locale}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) {
          return;
        }
        const result = (await response.json()) as TranslationsResult;
        if (!controller.signal.aborted) {
          setRemote({
            locale,
            catalogs: Object.fromEntries(
              Object.entries(result.data.plugins).map(
                ([namespace, messages]) => [
                  `plugin.${namespace}`,
                  { [locale]: messages },
                ],
              ),
            ),
          });
        }
      })
      .catch(() => {
        /* Bundled catalogs keep the UI usable while Core is unavailable. */
      });
    return () => controller.abort();
  }, [locale, enabledKey]);
  const catalogs = useMemo(
    () => ({
      core: coreTranslations,
      ...Object.fromEntries(
        plugins.map((plugin) => [
          `plugin.${plugin.namespace}`,
          plugin.definition.translations ?? {},
        ]),
      ),
      ...(remote?.locale === locale ? remote.catalogs : {}),
    }),
    [plugins, remote, locale],
  );
  return (
    <PluginRegistryContext.Provider value={registry}>
      <TranslationProvider
        locale={locale}
        catalogs={catalogs}
      >
        {children}
      </TranslationProvider>
    </PluginRegistryContext.Provider>
  );
}

export function useUiPlugins() {
  return useContext(PluginRegistryContext).plugins;
}

export function usePluginUiStatus() {
  return useContext(PluginRegistryContext);
}

export function usePluginPages(): ResolvedPluginPage[] {
  const { plugins, staticPages = [] } = useContext(PluginRegistryContext);
  const { translate } = useTranslations();
  return useMemo(
    () => mergeResolvedPluginPages(plugins, staticPages, translate),
    [plugins, staticPages, translate],
  );
}
