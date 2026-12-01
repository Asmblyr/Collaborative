export interface ExtractedPluginPageMeta {
  packageName: string;
  namespace: string;
  id: string;
  title: string;
  titleKey?: string;
  icon?: string;
  group?: string;
  workspace?: string;
  order?: number;
  description?: string;
  badge?: { readonly endpoint: string; readonly pollIntervalMs?: number };
}

export function extractStaticPluginPages(
  source: string,
  packageName: string,
  namespace: string,
): ExtractedPluginPageMeta[];

export function generatePluginNavMeta(
  projectPackage: URL,
  output: string,
  source?: boolean,
): Promise<void>;
