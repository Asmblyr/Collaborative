import type { NextConfig } from "next";
import { generateUiRegistry } from "@asmblyr-collaborative/kit/node";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";
import { generatePluginNavMeta } from "./scripts/plugin-nav-meta.mjs";

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: path.resolve(process.cwd(), "../.."),
  distDir: process.env.ASMBLYR_VISUAL_TEST === "1" ? ".next-visual" : ".next",
  async redirects() {
    return [
      {
        source: "/system-settings/:path*",
        destination: "/admin/settings/:path*",
        permanent: true,
      },
    ];
  },
  // Authorization codes must not enter the development access log.
  logging: {
    incomingRequests: {
      ignore: [
        /^\/sign\/sso\/[a-z0-9_]+\/callback(?:\?|$)/,
        /^\/connections\/google\/callback(?:\?|$)/,
        /^\/oauth\//,
      ],
    },
  },
  async headers() {
    return [
      {
        source: "/oauth/:path*",
        headers: [
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
      {
        source: "/login",
        headers: [
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      {
        source: "/notification-sw.js",
        headers: [
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
};

export default async function config(phase: string): Promise<NextConfig> {
  const projectPackage = pathToFileURL(
    path.resolve(process.cwd(), "../../package.json"),
  );
  const useSource = phase === PHASE_DEVELOPMENT_SERVER;
  await generateUiRegistry(
    projectPackage,
    path.resolve(process.cwd(), "src/generated/plugin-ui.ts"),
    useSource,
  );
  await generatePluginNavMeta(
    projectPackage,
    path.resolve(process.cwd(), "src/generated/plugin-nav-meta.ts"),
    useSource,
  );
  return nextConfig;
}
