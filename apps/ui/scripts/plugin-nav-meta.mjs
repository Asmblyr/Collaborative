import { createRequire } from "node:module";
import { mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const NAMESPACE_PATTERN = /^[a-z][a-z0-9_-]{0,63}$/;
const PAGE_ID_PATTERN = /^[a-z][a-z0-9-]*$/;
const ICON_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;

function isLocalPluginPackage(projectDirectory, packageDirectory) {
  const relative = path.relative(projectDirectory, packageDirectory);
  return (
    relative !== "" &&
    !relative.startsWith("..") &&
    !path.isAbsolute(relative) &&
    !relative.split(path.sep).includes("node_modules")
  );
}

/**
 * Strip single-line and block comments while preserving string literals.
 */
function stripComments(source) {
  let out = "";
  let i = 0;
  const len = source.length;
  while (i < len) {
    const ch = source[i];
    const next = source[i + 1];
    if (ch === '"' || ch === "'" || ch === "`") {
      const quote = ch;
      out += ch;
      i += 1;
      while (i < len) {
        const cur = source[i];
        out += cur;
        if (cur === "\\") {
          i += 1;
          if (i < len) {
            out += source[i];
          }
        } else if (cur === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }
    if (ch === "/" && next === "/") {
      i += 2;
      while (i < len && source[i] !== "\n") {
        i += 1;
      }
      continue;
    }
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < len && !(source[i] === "*" && source[i + 1] === "/")) {
        i += 1;
      }
      i += 2;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

/** Find matching closing delimiter starting from an opening `[` or `{`. */
function findMatchingBracket(source, startIndex, openChar, closeChar) {
  let depth = 0;
  let i = startIndex;
  const len = source.length;
  while (i < len) {
    const ch = source[i];
    if (ch === '"' || ch === "'" || ch === "`") {
      const quote = ch;
      i += 1;
      while (i < len) {
        if (source[i] === "\\") {
          i += 2;
          continue;
        }
        if (source[i] === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }
    if (ch === openChar) {
      depth += 1;
    } else if (ch === closeChar) {
      depth -= 1;
      if (depth === 0) {
        return i;
      }
    }
    i += 1;
  }
  return -1;
}

/** Split top-level object literals `{ ... }` inside an array body string. */
function extractTopLevelObjects(arrayBody) {
  const objects = [];
  let i = 0;
  const len = arrayBody.length;
  while (i < len) {
    const ch = arrayBody[i];
    if (ch === '"' || ch === "'" || ch === "`") {
      const quote = ch;
      i += 1;
      while (i < len) {
        if (arrayBody[i] === "\\") {
          i += 2;
          continue;
        }
        if (arrayBody[i] === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }
    if (ch === "{") {
      const end = findMatchingBracket(arrayBody, i, "{", "}");
      if (end === -1) break;
      objects.push(arrayBody.slice(i + 1, end));
      i = end + 1;
      continue;
    }
    i += 1;
  }
  return objects;
}

function unescapeStringLiteral(raw) {
  if (raw.startsWith('"')) {
    try {
      return JSON.parse(raw);
    } catch {
      return raw.slice(1, -1);
    }
  }
  const inner = raw.slice(1, -1);
  return inner
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\r")
    .replace(/\\t/g, "\t")
    .replace(/\\'/g, "'")
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, "\\");
}

function readStringProp(objectBody, propName) {
  const pattern = new RegExp(
    `(?:^|[,{\\s])(?:"${propName}"|'${propName}'|${propName})\\s*:\\s*("(?:[^"\\\\]|\\\\.)*"|'(?:[^'\\\\]|\\\\.)*')`,
  );
  const match = pattern.exec(objectBody);
  return match ? unescapeStringLiteral(match[1]) : undefined;
}

function readNumberProp(objectBody, propName) {
  const pattern = new RegExp(
    `(?:^|[,{\\s])(?:"${propName}"|'${propName}'|${propName})\\s*:\\s*(-?\\d+(?:\\.\\d+)?)\\b`,
  );
  const match = pattern.exec(objectBody);
  if (!match) return undefined;
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : undefined;
}

function readBadgeProp(objectBody) {
  const pattern = /(?:^|[,\{\s])(?:"badge"|'badge'|badge)\s*:\s*\{/;
  const match = pattern.exec(objectBody);
  if (!match) return undefined;
  const openIdx = match.index + match[0].length - 1;
  const closeIdx = findMatchingBracket(objectBody, openIdx, "{", "}");
  if (closeIdx === -1) return undefined;
  const badgeBody = objectBody.slice(openIdx + 1, closeIdx);
  const endpoint = readStringProp(badgeBody, "endpoint");
  if (!endpoint || !endpoint.startsWith("/")) return undefined;
  const pollIntervalMs = readNumberProp(badgeBody, "pollIntervalMs");
  return pollIntervalMs !== undefined
    ? { endpoint, pollIntervalMs }
    : { endpoint };
}

/**
 * Pure static parser: extracts serializable page navigation metadata from a
 * plugin's UI entrypoint source without executing any plugin code.
 */
export function extractStaticPluginPages(source, packageName, namespace) {
  const cleaned = stripComments(source);
  const pagesProp = /(?:^|[,\{\s])(?:"pages"|'pages'|pages)\s*:\s*\[/.exec(
    cleaned,
  );
  if (!pagesProp) {
    return [];
  }
  const arrayStart = pagesProp.index + pagesProp[0].length - 1;
  const arrayEnd = findMatchingBracket(cleaned, arrayStart, "[", "]");
  if (arrayEnd === -1) {
    return [];
  }
  const arrayBody = cleaned.slice(arrayStart + 1, arrayEnd);
  const objects = extractTopLevelObjects(arrayBody);
  const seen = new Set();
  const entries = [];

  for (const body of objects) {
    const id = readStringProp(body, "id");
    const title = readStringProp(body, "title");
    if (!id || !title || !PAGE_ID_PATTERN.test(id) || !title.trim()) {
      continue;
    }
    if (seen.has(id)) {
      continue;
    }
    seen.add(id);

    const titleKey = readStringProp(body, "titleKey");
    const iconRaw = readStringProp(body, "icon");
    const icon =
      iconRaw && ICON_NAME_PATTERN.test(iconRaw) ? iconRaw : undefined;
    const group = readStringProp(body, "group")?.trim() || undefined;
    const workspace = readStringProp(body, "workspace")?.trim() || undefined;
    const placementRaw = readStringProp(body, "placement")?.trim();
    const placement =
      placementRaw &&
      ["auto", "switcher", "topbar", "launcher", "sidebar", "hidden"].includes(
        placementRaw,
      )
        ? placementRaw
        : undefined;
    const order = readNumberProp(body, "order");
    const description =
      readStringProp(body, "description")?.trim() || undefined;
    const badge = readBadgeProp(body);

    const entry = {
      packageName,
      namespace,
      id,
      title,
      ...(titleKey ? { titleKey } : {}),
      ...(icon ? { icon } : {}),
      ...(group ? { group } : {}),
      ...(workspace ? { workspace } : {}),
      ...(placement ? { placement } : {}),
      ...(order !== undefined ? { order } : {}),
      ...(description ? { description } : {}),
      ...(badge ? { badge } : {}),
    };
    entries.push(entry);
  }
  return entries;
}

/**
 * Generate static plugin navigation metadata file alongside `plugin-ui.ts`.
 * Never executes plugin code; safe for disabled packages and SSR hydration.
 */
export async function generatePluginNavMeta(
  projectPackage,
  output,
  source = false,
) {
  const project = JSON.parse(await readFile(projectPackage, "utf8"));
  const names = Array.isArray(project.asmblyr?.plugins)
    ? project.asmblyr.plugins
    : [];
  const resolve = createRequire(projectPackage).resolve;
  const projectDirectory = path.dirname(fileURLToPath(projectPackage));
  const allEntries = [];

  for (const name of names) {
    if (typeof name !== "string") continue;
    let metadataPath;
    let metadata;
    try {
      metadataPath = await realpath(resolve(`${name}/package.json`));
      metadata = JSON.parse(await readFile(metadataPath, "utf8"));
    } catch {
      continue;
    }
    if (!metadata.exports?.["./ui"]) continue;
    const namespace = metadata.asmblyr?.manifest?.namespace;
    if (typeof namespace !== "string" || !NAMESPACE_PATTERN.test(namespace)) {
      continue;
    }

    let extracted = [];
    const local = isLocalPluginPackage(
      projectDirectory,
      path.dirname(metadataPath),
    );
    const candidateFiles = [];
    if (source && local) {
      candidateFiles.push(path.join(path.dirname(metadataPath), "ui/index.ts"));
      candidateFiles.push(
        path.join(path.dirname(metadataPath), "ui/index.tsx"),
      );
    }
    try {
      candidateFiles.push(resolve(`${name}/ui`));
    } catch {
      // Fallback to source path below if built export is absent.
    }
    if (!source && local) {
      candidateFiles.push(path.join(path.dirname(metadataPath), "ui/index.ts"));
    }

    for (const file of candidateFiles) {
      try {
        const text = await readFile(file, "utf8");
        extracted = extractStaticPluginPages(text, name, namespace);
        if (extracted.length > 0) break;
      } catch {
        // Try next candidate path.
      }
    }

    allEntries.push(...extracted);
  }

  const content = [
    "// Generated static plugin navigation metadata for SSR hydration. Activation is checked at runtime.",
    'import type { StaticPluginPageMeta } from "@/components/plugins/plugin-nav-types";',
    `export const staticPluginPages: readonly StaticPluginPageMeta[] = ${JSON.stringify(allEntries, null, 2)};`,
    "",
  ].join("\n");

  await mkdir(path.dirname(output), { recursive: true });
  const previous = await readFile(output, "utf8").catch(() => "");
  if (previous !== content) {
    await writeFile(output, content);
  }
}
