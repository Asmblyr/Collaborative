"use client";

import { createContext } from "react";
import type { LoadedUiPlugin } from "./registry-loader";
import type { StaticPluginPageMeta } from "./plugin-nav-types";

export const PluginRegistryContext = createContext<{
  plugins: LoadedUiPlugin[];
  staticPages?: readonly StaticPluginPageMeta[];
  pending: boolean;
  failedNamespaces: string[];
  retry: () => void;
}>({
  plugins: [],
  staticPages: [],
  pending: false,
  failedNamespaces: [],
  retry: () => undefined,
});
