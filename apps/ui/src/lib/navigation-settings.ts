import { cache } from "react";
import {
  initialNavigationSettings,
  type NavigationSettings,
} from "@asmblyr-collaborative/contracts";
import { coreAddress } from "./session";

export const loadNavigationSettings = cache(
  async (token: string): Promise<NavigationSettings> => {
    try {
      const response = await fetch(coreAddress("/navigation"), {
        headers: { authorization: `Bearer ${token}` },
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) {
        return {
          ...initialNavigationSettings,
          extensions: {},
          collectionIcons: {},
        };
      }
      const result = (await response.json()) as { data?: NavigationSettings };
      if (!result.data) {
        return {
          ...initialNavigationSettings,
          extensions: {},
          collectionIcons: {},
        };
      }
      return {
        extensionMode:
          result.data.extensionMode ?? initialNavigationSettings.extensionMode,
        iconStyle: result.data.iconStyle ?? initialNavigationSettings.iconStyle,
        extensions: result.data.extensions ?? {},
        collectionIcons: result.data.collectionIcons ?? {},
      };
    } catch {
      return {
        ...initialNavigationSettings,
        extensions: {},
        collectionIcons: {},
      };
    }
  },
);
