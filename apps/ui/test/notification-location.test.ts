import assert from "node:assert/strict";
import test from "node:test";
import { notificationHref } from "../src/components/notifications/location.js";

test("inbox navigation addresses a plugin panel and entity without treating data as a URL", () => {
  const result = notificationHref({
    id: "notice",
    source: "comments",
    category: "comment",
    title: null,
    panelId: "discussion",
    targetId: "a/b?&",
    collection: "articles",
    collectionDisplayName: null,
    item: "x/y?z#",
    itemLabel: "Article Title",
    actorId: null,
    actorName: null,
    preview: "text",
    card: null,
    createdAt: "2026-10-05T00:00:00Z",
    readAt: null,
  });
  const url = new URL(result, "https://example.test");
  assert.equal(url.origin, "https://example.test");
  assert.equal(url.pathname, "/items/articles/x%2Fy%3Fz%23");
  assert.equal(url.searchParams.get("panel"), "plugin:comments:discussion");
  assert.equal(url.searchParams.get("target"), "a/b?&");
});

test("record-level notifications without panelId navigate directly to the record", () => {
  const item = {
    id: "assign-1",
    source: "core",
    category: "assignment" as const,
    title: "Назначение: Исполнитель",
    panelId: null,
    targetId: null,
    collection: "tasks",
    collectionDisplayName: "Задачи",
    item: "42",
    itemLabel: "Подготовить релиз",
    actorId: null,
    actorName: "Анна",
    preview: "Назначение в поле «Исполнитель»",
    card: null,
    createdAt: "2026-11-28T00:00:00Z",
    readAt: null,
  };
  assert.equal(notificationHref(item), "/items/tasks/42");
  assert.equal(
    notificationHref(
      { ...item, panelId: "discussion", targetId: "c1" },
      "record",
    ),
    "/items/tasks/42",
  );
});
