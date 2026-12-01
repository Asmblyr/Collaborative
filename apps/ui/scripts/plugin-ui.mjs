import { generateUiRegistry } from "@asmblyr-collaborative/kit/node";
import { fileURLToPath } from "node:url";
import { generatePluginNavMeta } from "./plugin-nav-meta.mjs";

const projectPackage = new URL("../../../package.json", import.meta.url);

await generateUiRegistry(
  projectPackage,
  fileURLToPath(new URL("../src/generated/plugin-ui.ts", import.meta.url)),
  true,
);

await generatePluginNavMeta(
  projectPackage,
  fileURLToPath(
    new URL("../src/generated/plugin-nav-meta.ts", import.meta.url),
  ),
  true,
);
