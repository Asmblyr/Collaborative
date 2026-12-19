import assert from "node:assert/strict";
import test from "node:test";
import {
  extractPlainText,
  markdownToTiptapDoc,
  sanitizeLinkHref,
  tiptapDocToMarkdown,
} from "../../../packages/plugin-wiki/shared/markdown.ts";
import { normalizeSlug } from "../../../packages/plugin-wiki/server/wiki/access.ts";

test("markdown <-> tiptap round-trips headings, inline marks, lists, callouts, code, and data blocks", () => {
  const input = [
    "# Обзор проекта",
    "",
    "Текст с **жирным**, *курсивом*, ~~зачёркнутым~~, `кодом` и [ссылкой](https://example.com/docs).",
    "",
    "> [!WARN]",
    "> Проверить права доступа перед публикацией.",
    "",
    "- Первый пункт",
    "- Второй пункт",
    "",
    "1. Шаг один",
    "2. Шаг два",
    "",
    "> Обычная цитата",
    "",
    "```sql",
    "SELECT 1;",
    "```",
    "",
    "---",
    "",
    "```asmblyr-table",
    JSON.stringify(
      {
        title: "Активные задачи",
        collection: "tasks",
        fields: ["title", "status"],
        direction: "desc",
        limit: 10,
        filter: null,
      },
      null,
      2,
    ),
    "```",
    "",
    "```asmblyr-kpi",
    JSON.stringify(
      {
        title: "Открытые",
        subtitle: "в работе",
        collection: "tasks",
        tone: "ok",
        filter: null,
      },
      null,
      2,
    ),
    "```",
    "",
    "```mermaid",
    "flowchart LR",
    "  A --> B",
    "```",
  ].join("\n");

  const doc = markdownToTiptapDoc(input);
  assert.equal(doc.type, "doc");
  const serialized = tiptapDocToMarkdown(doc);
  assert.equal(serialized, input);
});

test("markdown parser strips unsafe link protocols and handles malformed block JSON safely", () => {
  assert.equal(sanitizeLinkHref("javascript:alert(1)"), null);
  assert.equal(sanitizeLinkHref("//evil.example"), null);
  assert.equal(sanitizeLinkHref("data:text/html,hi"), null);
  assert.equal(
    sanitizeLinkHref("https://example.com/a"),
    "https://example.com/a",
  );
  assert.equal(sanitizeLinkHref("/items/tasks/1"), "/items/tasks/1");
  assert.equal(sanitizeLinkHref("#section"), "#section");

  const unsafeDoc = markdownToTiptapDoc(
    "Клик [сюда](javascript:alert(1))\n\n```asmblyr-table\n{not valid json\n```\n\n```asmblyr-kpi\n[]\n```",
  );
  const paragraph = unsafeDoc.content?.[0];
  assert.equal(paragraph?.type, "paragraph");
  const serialized = tiptapDocToMarkdown(unsafeDoc);
  assert.equal(serialized.includes("javascript:"), false);
  assert.equal(unsafeDoc.content?.[1]?.type, "asmblyrTable");
  assert.equal(unsafeDoc.content?.[2]?.type, "asmblyrKpi");
});

test("extractPlainText keeps readable content and block titles without markdown or JSON noise", () => {
  const md = [
    "## Релиз 2.0",
    "Проверьте [чек-лист](https://example.com) и **миграции**.",
    "```asmblyr-kpi",
    '{"title":"Критические баги","subtitle":"P0","collection":"bugs"}',
    "```",
    "```mermaid",
    "flowchart LR\nA-->B",
    "```",
  ].join("\n");
  const plain = extractPlainText(md);
  assert.match(plain, /Релиз 2\.0/);
  assert.match(plain, /чек-лист/);
  assert.match(plain, /миграции/);
  assert.match(plain, /Критические баги/);
  assert.doesNotMatch(plain, /flowchart/);
  assert.doesNotMatch(plain, /https:\/\/example\.com/);
});

test("normalizeSlug transliterates Cyrillic titles and falls back safely", () => {
  assert.equal(normalizeSlug("База знаний команды"), "baza-znanii-komandy");
  assert.equal(normalizeSlug("   !!!  ", "space"), "space");
  assert.equal(normalizeSlug("API & SDK Guide"), "api-sdk-guide");
});
