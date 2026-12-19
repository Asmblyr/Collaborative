"use client";

import { Node, ReactNodeViewRenderer } from "@tiptap/react";
import { CalloutView } from "./callout-view.tsx";
import { KpiBlockView } from "./kpi-block-view.tsx";
import { MermaidBlockView } from "./mermaid-block-view.tsx";
import { TableBlockView } from "./table-block-view.tsx";

export const WikiCallout = Node.create({
  name: "wikiCallout",
  group: "block",
  content: "block+",
  defining: true,
  addAttributes() {
    return {
      tone: {
        default: "info",
      },
    };
  },
  parseHTML() {
    return [{ tag: "div[data-wiki-callout]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["div", { ...HTMLAttributes, "data-wiki-callout": "" }, 0];
  },
  addNodeView() {
    return ReactNodeViewRenderer(CalloutView);
  },
});

export const WikiTableBlock = Node.create({
  name: "asmblyrTable",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return {
      config: {
        default: {
          collection: "",
          limit: 20,
          direction: "desc",
        },
      },
    };
  },
  parseHTML() {
    return [{ tag: "div[data-asmblyr-table]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["div", { ...HTMLAttributes, "data-asmblyr-table": "" }];
  },
  addNodeView() {
    return ReactNodeViewRenderer(TableBlockView);
  },
});

export const WikiKpiBlock = Node.create({
  name: "asmblyrKpi",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return {
      config: {
        default: {
          title: "Метрика",
          collection: "",
          tone: "info",
        },
      },
    };
  },
  parseHTML() {
    return [{ tag: "div[data-asmblyr-kpi]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["div", { ...HTMLAttributes, "data-asmblyr-kpi": "" }];
  },
  addNodeView() {
    return ReactNodeViewRenderer(KpiBlockView);
  },
});

export const WikiMermaidBlock = Node.create({
  name: "mermaidBlock",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return {
      code: {
        default: "flowchart LR\n  A[Старт] --> B[Результат]",
      },
    };
  },
  parseHTML() {
    return [{ tag: "div[data-mermaid-block]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["div", { ...HTMLAttributes, "data-mermaid-block": "" }];
  },
  addNodeView() {
    return ReactNodeViewRenderer(MermaidBlockView);
  },
});
