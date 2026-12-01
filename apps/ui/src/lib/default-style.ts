import { themeStyles, type ThemeStyle } from "@asmblyr-collaborative/contracts";

/**
 * Installation-level default style preset, read at request time on the server.
 * Set ASMBLYR_DEFAULT_STYLE (e.g. "cobalt"); unknown or unset values fall back
 * to "neutral" so existing installs keep their current look.
 */
export function defaultThemeStyle(
  env: Record<string, string | undefined> = process.env,
): ThemeStyle {
  const value = env.ASMBLYR_DEFAULT_STYLE?.trim().toLowerCase();
  return themeStyles.find((style) => style === value) ?? "neutral";
}
