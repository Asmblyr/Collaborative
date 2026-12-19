"use client";

import { createContext, useContext } from "react";
import type { PluginRequest } from "@asmblyr-collaborative/kit/ui";
import type { WikiCollectionMeta } from "../api/wiki.ts";

export interface WikiEditorRuntime {
  request: PluginRequest;
  collections: WikiCollectionMeta[];
  editable: boolean;
}

const noopRequest: PluginRequest = async () => {
  throw new Error("Wiki editor runtime unavailable");
};

export const WikiEditorRuntimeContext = createContext<WikiEditorRuntime>({
  request: noopRequest,
  collections: [],
  editable: false,
});

export function useWikiEditorRuntime(): WikiEditorRuntime {
  return useContext(WikiEditorRuntimeContext);
}
