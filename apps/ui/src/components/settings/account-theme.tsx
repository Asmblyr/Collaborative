"use client";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useTheme } from "next-themes";
import { apiRequest } from "@/lib/api-request";
import type {
  ThemeStyle,
  UiLocale,
  UserPreferences,
} from "@asmblyr-collaborative/contracts";
import { useTranslations } from "@asmblyr-collaborative/kit/ui/i18n";
import { useAppearance } from "./appearance-provider";
import { useToast } from "@/components/ui/toast";

type Theme = "light" | "dark" | "system";

function setThemeCookie(theme: Theme) {
  if (typeof document === "undefined") {
    return;
  }
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `asmblyr-theme=${theme}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
}

/**
 * Applies the resolved mode to <html> synchronously so a switch is visible
 * immediately, without waiting for the next-themes effect or a reload.
 */
function applyThemeNow(theme: Theme) {
  if (typeof document === "undefined") {
    return;
  }
  const resolved =
    theme === "system"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light"
      : theme;
  const root = document.documentElement;
  root.classList.toggle("dark", resolved === "dark");
  root.classList.toggle("light", resolved === "light");
  root.style.colorScheme = resolved;
}

const Context = createContext<{
  saveTheme: (theme: Theme) => void;
  saveStyle: (style: ThemeStyle) => void;
  saveLocale: (locale: UiLocale) => void;
  timezone: string | null;
  saveTimezone: (timezone: string | null) => Promise<boolean>;
  error: string;
  ready: boolean;
} | null>(null);

export function AccountTheme({ children }: { children: React.ReactNode }) {
  const { theme: currentTheme, setTheme } = useTheme();
  const {
    style: currentStyle,
    locale: currentLocale,
    setStyle,
    setLocale,
  } = useAppearance();
  const { t } = useTranslations();
  const toast = useToast();
  const [ready, setReady] = useState(false);
  const [timezone, setTimezone] = useState<string | null>(null);
  const [error, setError] = useState("");
  const queue = useRef(Promise.resolve(true));
  // next-themes recreates setTheme on every change, so keep it out of effect
  // dependencies: re-running the profile load would restore the stale value.
  const setThemeRef = useRef(setTheme);
  useEffect(() => {
    setThemeRef.current = setTheme;
  }, [setTheme]);
  // Set once the user changes appearance before the profile has loaded.
  const touched = useRef({ theme: false, style: false, locale: false });
  const committed = useRef<{
    theme: Theme | undefined;
    style: ThemeStyle;
    locale: UiLocale;
  }>({
    theme:
      currentTheme === "light" ||
      currentTheme === "dark" ||
      currentTheme === "system"
        ? currentTheme
        : undefined,
    style: currentStyle,
    locale: currentLocale,
  });

  useEffect(() => {
    let active = true;
    void apiRequest<UserPreferences>("/api/users/me/preferences")
      .then((result) => {
        if (active) {
          const resolvedTheme = result.theme ?? "system";
          committed.current = {
            theme: touched.current.theme
              ? committed.current.theme
              : resolvedTheme,
            style: touched.current.style
              ? committed.current.style
              : result.style,
            locale: touched.current.locale
              ? committed.current.locale
              : result.locale,
          };
          if (!touched.current.theme) {
            setThemeRef.current(resolvedTheme);
            setThemeCookie(resolvedTheme);
          }
          if (!touched.current.style) {
            setStyle(result.style);
          }
          if (!touched.current.locale) {
            setLocale(result.locale);
          }
          setTimezone(result.timezone);
          setReady(true);
        }
      })
      .catch(() => {
        if (active) {
          setError("appearance.loadError");
          setReady(true);
        }
      });
    return () => {
      active = false;
    };
  }, [setStyle, setLocale]);

  function save(patch: Partial<UserPreferences>) {
    setError("");
    queue.current = queue.current.then(async () => {
      try {
        await apiRequest("/api/users/me/preferences", "PATCH", patch);
        setError("");
        return true;
      } catch {
        setError("appearance.saveError");
        return false;
      }
    });
    return queue.current;
  }

  return (
    <Context.Provider
      value={{
        timezone,
        saveTimezone: async (value) => {
          if (value === timezone) {
            return true;
          }
          const result = await save({ timezone: value });
          if (result) {
            setTimezone(value);
            toast.success(t("common.saved"));
          }
          return result;
        },
        saveTheme: (theme) => {
          const previousTheme =
            committed.current.theme ??
            (currentTheme === "light" ||
            currentTheme === "dark" ||
            currentTheme === "system"
              ? currentTheme
              : undefined);
          if (previousTheme === theme && currentTheme === theme) {
            return;
          }
          committed.current.theme = theme;
          touched.current.theme = true;
          setTheme(theme);
          applyThemeNow(theme);
          setThemeCookie(theme);
          void save({ theme }).then((saved) => {
            if (saved) {
              toast.success(t("common.saved"));
            } else {
              committed.current.theme = previousTheme;
              if (previousTheme) {
                setTheme(previousTheme);
                applyThemeNow(previousTheme);
                setThemeCookie(previousTheme);
              }
            }
          });
        },
        saveStyle: (style) => {
          const previousStyle = committed.current.style;
          if (previousStyle === style) {
            return;
          }
          committed.current.style = style;
          touched.current.style = true;
          document.documentElement.dataset.style = style;
          setStyle(style);
          void save({ style }).then((saved) => {
            if (saved) {
              toast.success(t("common.saved"));
            } else {
              committed.current.style = previousStyle;
              document.documentElement.dataset.style = previousStyle;
              setStyle(previousStyle);
            }
          });
        },
        saveLocale: (locale) => {
          const previousLocale = committed.current.locale;
          if (previousLocale === locale) {
            return;
          }
          committed.current.locale = locale;
          touched.current.locale = true;
          setLocale(locale);
          void save({ locale }).then((saved) => {
            if (!saved) {
              committed.current.locale = previousLocale;
            }
          });
        },
        error: error ? t(error) : "",
        ready,
      }}
    >
      {children}
    </Context.Provider>
  );
}

export function useOptionalAccountTheme() {
  return useContext(Context);
}

export function useAccountTheme() {
  const context = useContext(Context);
  if (!context) {
    throw new Error("AccountTheme provider required");
  }
  return context;
}
