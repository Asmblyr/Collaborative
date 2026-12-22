import type { Metadata } from "next";
import "./globals.css";
import { ThemeProvider } from "next-themes";
import { cookies } from "next/headers";
import { themeStyles, type ThemeStyle } from "@asmblyr-collaborative/contracts";
import { AppearanceProvider } from "@/components/settings/appearance-provider";
import { Toaster } from "@/components/ui/toast";
import { defaultThemeStyle } from "@/lib/default-style";

export const metadata: Metadata = {
  title: "Quorum",
  description: "Quorum by Asmblyr — self-hosted workspace for PostgreSQL data",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const jar = await cookies();
  const savedStyle = jar.get("asmblyr-style")?.value;
  const style: ThemeStyle = themeStyles.includes(savedStyle as ThemeStyle)
    ? (savedStyle as ThemeStyle)
    : defaultThemeStyle();
  const savedTheme = jar.get("asmblyr-theme")?.value;
  const defaultTheme =
    savedTheme === "light" || savedTheme === "dark" || savedTheme === "system"
      ? savedTheme
      : "system";
  const locale = jar.get("asmblyr-locale")?.value === "en" ? "en" : "ru";
  return (
    <html
      lang={locale}
      data-style={style}
      className="font-sans antialiased"
      suppressHydrationWarning
    >
      <body>
        <ThemeProvider
          attribute="class"
          defaultTheme={defaultTheme}
          enableSystem
          disableTransitionOnChange
        >
          <AppearanceProvider
            initialStyle={style}
            initialLocale={locale}
          >
            {children}
            <Toaster />
          </AppearanceProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
