import {
  parseKpiBlockConfig,
  parseTableBlockConfig,
  sanitizeLinkHref,
} from "./markdown-parse.ts";
import type { WikiTiptapMark, WikiTiptapNode } from "./types.ts";

function serializeInlineNode(node: WikiTiptapNode): string {
  if (node.type === "hardBreak") {
    return " ";
  }
  if (node.type !== "text") {
    return (node.content ?? []).map(serializeInlineNode).join("");
  }
  let text = node.text ?? "";
  const marks: WikiTiptapMark[] = node.marks ?? [];
  const hasCode = marks.some((mark) => mark.type === "code");
  if (hasCode) {
    text = `\`${text}\``;
  }
  for (const mark of marks) {
    if (mark.type === "bold") {
      text = `**${text}**`;
    } else if (mark.type === "italic") {
      text = `*${text}*`;
    } else if (mark.type === "strike") {
      text = `~~${text}~~`;
    }
  }
  const linkMark = marks.find((mark) => mark.type === "link");
  if (linkMark && typeof linkMark.attrs?.href === "string") {
    const safeHref = sanitizeLinkHref(linkMark.attrs.href);
    if (safeHref) {
      text = `[${text}](${safeHref})`;
    }
  }
  return text;
}

function serializeInlineContent(content?: WikiTiptapNode[]): string {
  return (content ?? []).map(serializeInlineNode).join("");
}

function serializeBlock(node: WikiTiptapNode): string {
  switch (node.type) {
    case "heading": {
      const level =
        typeof node.attrs?.level === "number"
          ? Math.min(3, Math.max(1, node.attrs.level))
          : 2;
      return `${"#".repeat(level)} ${serializeInlineContent(node.content)}`.trimEnd();
    }
    case "paragraph":
      return serializeInlineContent(node.content);
    case "bulletList":
      return (node.content ?? [])
        .map((item) => {
          const text = (item.content ?? [])
            .map((child) => serializeBlock(child))
            .join(" ")
            .trim();
          return `- ${text}`;
        })
        .join("\n");
    case "orderedList":
      return (node.content ?? [])
        .map((item, index) => {
          const text = (item.content ?? [])
            .map((child) => serializeBlock(child))
            .join(" ")
            .trim();
          return `${index + 1}. ${text}`;
        })
        .join("\n");
    case "blockquote": {
      const inner = (node.content ?? [])
        .map((child) => serializeBlock(child))
        .join("\n\n");
      return inner
        .split("\n")
        .map((line) => (line ? `> ${line}` : ">"))
        .join("\n");
    }
    case "wikiCallout": {
      const rawTone = String(node.attrs?.tone ?? "info").toUpperCase();
      const tone = ["INFO", "WARN", "OK", "CRIT"].includes(rawTone)
        ? rawTone
        : "INFO";
      const inner = (node.content ?? [])
        .map((child) => serializeBlock(child))
        .join("\n\n");
      const prefixed = inner
        .split("\n")
        .map((line) => (line ? `> ${line}` : ">"))
        .join("\n");
      return `> [!${tone}]\n${prefixed}`;
    }
    case "codeBlock": {
      const lang =
        typeof node.attrs?.language === "string" ? node.attrs.language : "";
      const text = (node.content ?? [])
        .map((child) => child.text ?? "")
        .join("");
      return `\`\`\`${lang}\n${text}\n\`\`\``;
    }
    case "horizontalRule":
      return "---";
    case "asmblyrTable": {
      const config = parseTableBlockConfig(
        JSON.stringify(node.attrs?.config ?? {}),
      );
      return `\`\`\`asmblyr-table\n${JSON.stringify(config, null, 2)}\n\`\`\``;
    }
    case "asmblyrKpi": {
      const config = parseKpiBlockConfig(
        JSON.stringify(node.attrs?.config ?? {}),
      );
      return `\`\`\`asmblyr-kpi\n${JSON.stringify(config, null, 2)}\n\`\`\``;
    }
    case "mermaidBlock": {
      const code = typeof node.attrs?.code === "string" ? node.attrs.code : "";
      return `\`\`\`mermaid\n${code}\n\`\`\``;
    }
    default:
      return (node.content ?? []).map(serializeBlock).join("\n\n");
  }
}

export function tiptapDocToMarkdown(doc: unknown): string {
  if (!doc || typeof doc !== "object") {
    return "";
  }
  const root = doc as WikiTiptapNode;
  const blocks = (root.content ?? []).map((child) => serializeBlock(child));
  const nonEmpty = blocks.filter((block, index) => {
    if (block.length > 0) {
      return true;
    }
    // Avoid trailing empty paragraphs when the whole doc is otherwise empty.
    return blocks.length > 1 && index < blocks.length - 1;
  });
  return nonEmpty.join("\n\n").trim();
}

export function extractPlainText(markdown: string): string {
  const normalized = (markdown || "").replaceAll("\r\n", "\n");
  const lines = normalized.split("\n");
  const chunks: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const fence = /^```([a-zA-Z0-9_-]*)\s*$/.exec(line);
    if (fence) {
      const lang = fence[1].toLowerCase();
      const body: string[] = [];
      i += 1;
      while (i < lines.length && !/^```\s*$/.test(lines[i])) {
        body.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) {
        i += 1;
      }
      if (lang === "asmblyr-table") {
        const cfg = parseTableBlockConfig(body.join("\n"));
        if (cfg.title) {
          chunks.push(cfg.title);
        }
        if (cfg.collection) {
          chunks.push(cfg.collection);
        }
      } else if (lang === "asmblyr-kpi") {
        const cfg = parseKpiBlockConfig(body.join("\n"));
        if (cfg.title) {
          chunks.push(cfg.title);
        }
        if (cfg.subtitle) {
          chunks.push(cfg.subtitle);
        }
        if (cfg.collection) {
          chunks.push(cfg.collection);
        }
      } else if (lang !== "mermaid") {
        chunks.push(body.join(" "));
      }
      continue;
    }

    const stripped = line
      .replace(/^>\s?\[!(?:INFO|WARN|OK|CRIT)\]\s*$/i, "")
      .replace(/^>\s?/, "")
      .replace(/^#{1,6}\s+/, "")
      .replace(/^[-*+]\s+/, "")
      .replace(/^\d+\.\s+/, "")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/[*_~`]/g, "")
      .trim();

    if (stripped) {
      chunks.push(stripped);
    }
    i += 1;
  }

  return chunks.join(" ").replace(/\s+/g, " ").trim();
}
