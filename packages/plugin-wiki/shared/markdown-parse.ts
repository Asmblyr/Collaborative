import type {
  WikiCalloutTone,
  WikiKpiBlockConfig,
  WikiTableBlockConfig,
  WikiTiptapMark,
  WikiTiptapNode,
} from "./types.ts";

const CALLOUT_TONES = new Set<WikiCalloutTone>(["info", "warn", "ok", "crit"]);

export function sanitizeLinkHref(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  if (trimmed.startsWith("/") || trimmed.startsWith("#")) {
    return trimmed.startsWith("//") ? null : trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function safeParseBlockJson<T extends object>(
  raw: string,
  fallback: T,
): T {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return fallback;
    }
    return { ...fallback, ...(parsed as Partial<T>) };
  } catch {
    return fallback;
  }
}

export function parseTableBlockConfig(raw: string): WikiTableBlockConfig {
  const base: WikiTableBlockConfig = {
    collection: "",
    limit: 20,
    direction: "desc",
    filter: null,
  };
  const parsed = safeParseBlockJson<WikiTableBlockConfig>(raw, base);
  return {
    ...(typeof parsed.title === "string" && parsed.title.trim()
      ? { title: parsed.title.trim() }
      : {}),
    collection: typeof parsed.collection === "string" ? parsed.collection : "",
    ...(Array.isArray(parsed.fields)
      ? {
          fields: parsed.fields.filter(
            (item): item is string => typeof item === "string" && item !== "",
          ),
        }
      : {}),
    ...(typeof parsed.sort === "string" && parsed.sort.trim()
      ? { sort: parsed.sort.trim() }
      : {}),
    direction: parsed.direction === "asc" ? "asc" : "desc",
    limit:
      typeof parsed.limit === "number" && Number.isFinite(parsed.limit)
        ? Math.min(100, Math.max(1, Math.trunc(parsed.limit)))
        : 20,
    filter:
      parsed.filter && typeof parsed.filter === "object" ? parsed.filter : null,
  };
}

export function parseKpiBlockConfig(raw: string): WikiKpiBlockConfig {
  const base: WikiKpiBlockConfig = {
    title: "Метрика",
    collection: "",
    tone: "info",
    filter: null,
  };
  const parsed = safeParseBlockJson<WikiKpiBlockConfig>(raw, base);
  const tone =
    parsed.tone === "neutral" ||
    parsed.tone === "info" ||
    parsed.tone === "ok" ||
    parsed.tone === "warn" ||
    parsed.tone === "crit"
      ? parsed.tone
      : "info";
  return {
    title:
      typeof parsed.title === "string" && parsed.title.trim()
        ? parsed.title.trim()
        : "Метрика",
    ...(typeof parsed.subtitle === "string" && parsed.subtitle.trim()
      ? { subtitle: parsed.subtitle.trim() }
      : {}),
    collection: typeof parsed.collection === "string" ? parsed.collection : "",
    tone,
    filter:
      parsed.filter && typeof parsed.filter === "object" ? parsed.filter : null,
  };
}

function pushText(
  out: WikiTiptapNode[],
  text: string,
  marks: WikiTiptapMark[],
): void {
  if (!text) {
    return;
  }
  const node: WikiTiptapNode = { type: "text", text };
  if (marks.length > 0) {
    node.marks = marks.map((m) =>
      m.attrs ? { ...m, attrs: { ...m.attrs } } : { ...m },
    );
  }
  out.push(node);
}

export function parseInlineMarkdown(
  input: string,
  inheritedMarks: WikiTiptapMark[] = [],
): WikiTiptapNode[] {
  const out: WikiTiptapNode[] = [];
  let cursor = 0;

  while (cursor < input.length) {
    const rest = input.slice(cursor);

    const codeMatch = /^`([^`\n]+)`/.exec(rest);
    if (codeMatch) {
      pushText(out, codeMatch[1], [...inheritedMarks, { type: "code" }]);
      cursor += codeMatch[0].length;
      continue;
    }

    const linkMatch = /^\[([^\]\n]+)\]\(([^)\s]+)\)/.exec(rest);
    if (linkMatch) {
      const safeHref = sanitizeLinkHref(linkMatch[2]);
      if (safeHref) {
        out.push(
          ...parseInlineMarkdown(linkMatch[1], [
            ...inheritedMarks,
            { type: "link", attrs: { href: safeHref } },
          ]),
        );
      } else {
        pushText(out, linkMatch[1], inheritedMarks);
      }
      cursor += linkMatch[0].length;
      continue;
    }

    const boldMatch = /^\*\*([^*]+?)\*\*/.exec(rest);
    if (boldMatch) {
      out.push(
        ...parseInlineMarkdown(boldMatch[1], [
          ...inheritedMarks,
          { type: "bold" },
        ]),
      );
      cursor += boldMatch[0].length;
      continue;
    }

    const strikeMatch = /^~~([^~]+?)~~/.exec(rest);
    if (strikeMatch) {
      out.push(
        ...parseInlineMarkdown(strikeMatch[1], [
          ...inheritedMarks,
          { type: "strike" },
        ]),
      );
      cursor += strikeMatch[0].length;
      continue;
    }

    const italicMatch = /^\*([^*\n]+?)\*/.exec(rest);
    if (italicMatch) {
      out.push(
        ...parseInlineMarkdown(italicMatch[1], [
          ...inheritedMarks,
          { type: "italic" },
        ]),
      );
      cursor += italicMatch[0].length;
      continue;
    }

    const nextSpecial = rest.slice(1).search(/[`[*~]/);
    const chunkLength = nextSpecial === -1 ? rest.length : nextSpecial + 1;
    pushText(out, rest.slice(0, chunkLength), inheritedMarks);
    cursor += chunkLength;
  }

  return out;
}

function makeParagraph(text: string): WikiTiptapNode {
  const inline = parseInlineMarkdown(text);
  return inline.length > 0
    ? { type: "paragraph", content: inline }
    : { type: "paragraph" };
}

function parseBlocks(lines: string[]): WikiTiptapNode[] {
  const nodes: WikiTiptapNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.trim() === "") {
      i += 1;
      continue;
    }

    const fenceMatch = /^```([a-zA-Z0-9_-]*)\s*$/.exec(line);
    if (fenceMatch) {
      const lang = fenceMatch[1].toLowerCase();
      const bodyLines: string[] = [];
      i += 1;
      while (i < lines.length && !/^```\s*$/.test(lines[i])) {
        bodyLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) {
        i += 1;
      }
      const rawBody = bodyLines.join("\n");
      if (lang === "asmblyr-table") {
        nodes.push({
          type: "asmblyrTable",
          attrs: { config: parseTableBlockConfig(rawBody) },
        });
      } else if (lang === "asmblyr-kpi") {
        nodes.push({
          type: "asmblyrKpi",
          attrs: { config: parseKpiBlockConfig(rawBody) },
        });
      } else if (lang === "mermaid") {
        nodes.push({
          type: "mermaidBlock",
          attrs: { code: rawBody },
        });
      } else {
        nodes.push({
          type: "codeBlock",
          attrs: lang ? { language: lang } : {},
          content: rawBody ? [{ type: "text", text: rawBody }] : undefined,
        });
      }
      continue;
    }

    if (/^(?:---|\*\*\*|___)\s*$/.test(line)) {
      nodes.push({ type: "horizontalRule" });
      i += 1;
      continue;
    }

    const headingMatch = /^(#{1,3})\s+(.*)$/.exec(line);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const inline = parseInlineMarkdown(headingMatch[2]);
      nodes.push({
        type: "heading",
        attrs: { level },
        ...(inline.length > 0 ? { content: inline } : {}),
      });
      i += 1;
      continue;
    }

    if (/^>\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^>\s?/, ""));
        i += 1;
      }
      const calloutMatch =
        quoteLines.length > 0
          ? /^\[!(INFO|WARN|OK|CRIT)\]\s*$/i.exec(quoteLines[0].trim())
          : null;
      if (calloutMatch) {
        const candidate = calloutMatch[1].toLowerCase() as WikiCalloutTone;
        const tone: WikiCalloutTone = CALLOUT_TONES.has(candidate)
          ? candidate
          : "info";
        const inner = parseBlocks(quoteLines.slice(1));
        nodes.push({
          type: "wikiCallout",
          attrs: { tone },
          content: inner.length > 0 ? inner : [{ type: "paragraph" }],
        });
      } else {
        const inner = parseBlocks(quoteLines);
        nodes.push({
          type: "blockquote",
          content: inner.length > 0 ? inner : [{ type: "paragraph" }],
        });
      }
      continue;
    }

    if (/^[-*+]\s+/.test(line)) {
      const items: WikiTiptapNode[] = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i])) {
        const itemText = lines[i].replace(/^[-*+]\s+/, "");
        items.push({
          type: "listItem",
          content: [makeParagraph(itemText)],
        });
        i += 1;
      }
      nodes.push({ type: "bulletList", content: items });
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const items: WikiTiptapNode[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i])) {
        const itemText = lines[i].replace(/^\d+\.\s+/, "");
        items.push({
          type: "listItem",
          content: [makeParagraph(itemText)],
        });
        i += 1;
      }
      nodes.push({ type: "orderedList", content: items });
      continue;
    }

    const paragraphLines: string[] = [line];
    i += 1;
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^```/.test(lines[i]) &&
      !/^#{1,3}\s+/.test(lines[i]) &&
      !/^>\s?/.test(lines[i]) &&
      !/^[-*+]\s+/.test(lines[i]) &&
      !/^\d+\.\s+/.test(lines[i]) &&
      !/^(?:---|\*\*\*|___)\s*$/.test(lines[i])
    ) {
      paragraphLines.push(lines[i]);
      i += 1;
    }
    nodes.push(makeParagraph(paragraphLines.join(" ")));
  }

  return nodes;
}

export function markdownToTiptapDoc(markdown: string): WikiTiptapNode {
  const normalized = (markdown || "").replaceAll("\r\n", "\n");
  const blocks = parseBlocks(normalized.split("\n"));
  return {
    type: "doc",
    content: blocks.length > 0 ? blocks : [{ type: "paragraph" }],
  };
}
