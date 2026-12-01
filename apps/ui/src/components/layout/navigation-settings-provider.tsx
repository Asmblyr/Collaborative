"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  initialNavigationSettings,
  type NavigationSettings,
} from "@asmblyr-collaborative/contracts";

interface NavigationSettingsContextValue {
  readonly settings: NavigationSettings;
  readonly setSettings: (next: NavigationSettings) => void;
}

const NavigationSettingsContext = createContext<NavigationSettingsContextValue>(
  {
    settings: initialNavigationSettings,
    setSettings: () => {},
  },
);

export function NavigationSettingsProvider({
  initial,
  children,
}: {
  initial?: NavigationSettings;
  children: ReactNode;
}) {
  const [override, setOverride] = useState<{
    base: NavigationSettings | undefined;
    value: NavigationSettings;
  } | null>(null);

  const settings =
    override && override.base === initial
      ? override.value
      : (initial ?? initialNavigationSettings);

  const setSettings = useCallback(
    (next: NavigationSettings) => {
      setOverride({ base: initial, value: next });
    },
    [initial],
  );

  const value = useMemo(
    () => ({ settings, setSettings }),
    [settings, setSettings],
  );

  return (
    <NavigationSettingsContext.Provider value={value}>
      {children}
    </NavigationSettingsContext.Provider>
  );
}

export function useNavigationSettings(): NavigationSettingsContextValue {
  return useContext(NavigationSettingsContext);
}
