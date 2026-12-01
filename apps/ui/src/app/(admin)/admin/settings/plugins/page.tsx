import { PluginsWorkspace } from "@/components/admin/settings/plugins/plugins-workspace";
import type { PluginSettingsEntry } from "@/components/admin/settings/plugins/types";
import type {
  ExtensionEntry,
  NavigationSettings,
} from "@asmblyr-collaborative/contracts";
import { loadNavigationSettings } from "@/lib/navigation-settings";
import { loadCollections } from "@/lib/collections";
import {
  requireSettingsSection,
  readSettingsResource,
} from "@/lib/settings-access";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams?: Promise<{ tab?: string }>;
}) {
  const params = searchParams ? await searchParams : {};
  const initialTab = params?.tab === "navigation" ? "navigation" : "packages";
  const { token, readOnly } = await requireSettingsSection("plugins");
  const [value, navigationSettings, catalog] = await Promise.all([
    readSettingsResource<PluginSettingsEntry[]>(token, "/settings/plugins"),
    loadNavigationSettings(token),
    loadCollections(token).catch(() => ({
      data: [],
      folders: [],
      online: false,
    })),
  ]);
  const registry: ExtensionEntry[] = [];
  let page = 1;
  while (true) {
    const chunk = await readSettingsResource<ExtensionEntry[]>(
      token,
      `/settings/extension-registry?limit=100&page=${page}`,
    );
    registry.push(...chunk);
    if (chunk.length < 100) {
      break;
    }
    page += 1;
  }
  const collectionSummaries = catalog.data
    .filter((entry) => !entry.hidden)
    .map((entry) => ({
      name: entry.name,
      displayName: entry.displayName,
    }));

  return (
    <PluginsWorkspace
      readOnly={readOnly}
      plugins={value}
      registry={registry}
      initialNavigation={navigationSettings as NavigationSettings}
      collections={collectionSummaries}
      initialTab={initialTab}
    />
  );
}
