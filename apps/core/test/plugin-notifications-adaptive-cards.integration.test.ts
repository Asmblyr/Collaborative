import "./support/require-test-database.js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { defineHook, type AdaptiveCard } from "@asmblyr-collaborative/kit";
import type { RealtimeEvent } from "@asmblyr-collaborative/contracts";
import { createClient } from "@asmblyr-collaborative/sdk";
import { loadPlugins } from "../src/plugins/load.js";
import { notificationFixture as fixture } from "./support/notification-fixture.js";
import { pluginItemsFixture } from "./support/plugin-items-fixture.js";

test("Adaptive Card quick-reply executes plugin H3 handler under caller permissions without leaking action_bindings", async (t) => {
  const f = await fixture(t);
  await f.call("PUT", `/collections/${f.collection}/display`, {
    displayField: "title",
  });
  const target = `/comments/${f.collection}/1`;
  await f.call(
    "PUT",
    `${target}/subscription`,
    { enabled: true },
    200,
    f.memberToken,
  );
  await f.call("POST", target, { body: "Проверь, пожалуйста, задачу" }, 201);

  const inbox = await f.call(
    "GET",
    "/notifications?unreadOnly=true",
    undefined,
    200,
    f.memberToken,
  );
  assert.equal(inbox.unread, 1);
  assert.equal(inbox.total, 1);
  const notice = inbox.data[0];
  assert.equal(notice.itemLabel, "Bravo");
  assert.equal(notice.category, "comment");
  assert.equal(notice.card?.type, "AdaptiveCard");
  assert.equal("action_bindings" in notice, false);
  assert.equal("actionBindings" in notice, false);

  // Missing required reply input is rejected with 400 before hitting the plugin.
  await f.call(
    "POST",
    `/notifications/${notice.id}/actions/quick_reply`,
    { inputs: { reply: "   " } },
    400,
    f.memberToken,
  );

  // Unknown input key is rejected.
  await f.call(
    "POST",
    `/notifications/${notice.id}/actions/quick_reply`,
    { inputs: { reply: "ok", injected: "nope" } },
    400,
    f.memberToken,
  );

  // Another user cannot execute someone else's notification action.
  await f.call(
    "POST",
    `/notifications/${notice.id}/actions/quick_reply`,
    { inputs: { reply: "stolen" } },
    404,
  );

  // Valid quick reply executes the comment plugin's H3 handler and marks the notification read.
  const executed = await f.call(
    "POST",
    `/notifications/${notice.id}/actions/quick_reply`,
    { inputs: { reply: "Проверил, всё отлично!" } },
    200,
    f.memberToken,
  );
  assert.equal(executed.status, "ok");
  assert.equal(executed.message, "Ответ отправлен");
  assert.ok(executed.notification.readAt);

  const comments = await f.call("GET", target, undefined, 200, f.memberToken);
  assert.equal(comments.page.total, "2");
  assert.equal(comments.data[0].body, "Проверил, всё отлично!");
});

test("action bindings cannot escape the owning plugin namespace or use path traversal", async (t) => {
  const f = await fixture(t);
  await f.call(
    "PUT",
    `/comments/${f.collection}/1/subscription`,
    { enabled: true },
    200,
    f.memberToken,
  );
  const card: AdaptiveCard = {
    type: "AdaptiveCard",
    version: "1.5",
    body: [{ type: "TextBlock", text: "Approve" }],
    actions: [
      {
        type: "Action.Execute",
        id: "go",
        title: "Go",
        verb: "go",
        associatedInputs: "none",
      },
    ],
  };

  for (const badPath of [
    `/items/${f.collection}/1`,
    `/comments/../items/${f.collection}/1`,
    `/comments/%2e%2e/items/${f.collection}/1`,
    `/comments/test?admin=1`,
  ]) {
    await f.call(
      "POST",
      "/comments/replay",
      {
        collection: f.collection,
        item: "1",
        eventId: randomUUID(),
        panelId: "discussion",
        targetId: randomUUID(),
        preview: "Escape attempt",
        card,
        actionBindings: {
          go: { method: "POST", path: badPath },
        },
      },
      400,
    );
  }
});

test("mentions notify authorized unsubscribed users, skip unauthorized users, and deduplicate with subscriptions", async (t) => {
  const f = await fixture(t);
  const target = `/comments/${f.collection}/1`;

  // Member is NOT subscribed yet, but is mentioned with read access.
  await f.call(
    "POST",
    target,
    { body: "Привет @member, глянь сюда", mentionUserIds: [f.member.id] },
    201,
  );

  const mentionsOnly = await f.call(
    "GET",
    "/notifications?category=mention",
    undefined,
    200,
    f.memberToken,
  );
  assert.equal(mentionsOnly.total, 1);
  assert.equal(mentionsOnly.data[0].category, "mention");

  // Subscribe member AND mention member on next comment -> single notification with category "mention".
  await f.call(
    "PUT",
    `${target}/subscription`,
    { enabled: true },
    200,
    f.memberToken,
  );
  await f.call(
    "POST",
    target,
    { body: "Второе упоминание", mentionUserIds: [f.member.id] },
    201,
  );
  const all = await f.call(
    "GET",
    "/notifications",
    undefined,
    200,
    f.memberToken,
  );
  assert.equal(all.total, 2);
  assert.equal(all.data[0].category, "mention");

  // Revoke member read access -> mention does NOT deliver.
  await f.db("asmblyr_user_policies").where({ user_id: f.member.id }).delete();
  await f.call(
    "POST",
    target,
    { body: "Секретное упоминание", mentionUserIds: [f.member.id] },
    201,
  );
  const count = await f
    .db("asmblyr_notifications")
    .where({ user_id: f.member.id })
    .count<{ count: string }[]>("id as count");
  assert.equal(Number(count[0].count), 2);
});

test("HookContext.notifications publishes transactionally on item updates and Core assignment notifications respect notifyOnAssign", async (t) => {
  const plugins = await loadPlugins(
    new URL("../../../package.json", import.meta.url),
    { sourcePlugins: true },
  );
  const comments = plugins.find((plugin) => plugin.namespace === "comments")!;
  let capturedAssignee: string | null = null;
  const hookPlugin = {
    ...comments,
    hooks: [
      ...(comments.hooks ?? []),
      {
        id: "workflow-notify",
        definition: defineHook("items.update", async (event, context) => {
          if (!capturedAssignee || !context.notifications) return;
          await context.notifications.publish({
            collection: event.collection,
            item: event.itemId,
            eventId: `hook_${context.requestId}`,
            category: "workflow",
            title: "Запись обновлена",
            preview: "Сработал хук обновления",
            audience: "mentions",
            mentionUserIds: [capturedAssignee],
          });
        }),
      },
    ],
  };

  const f = await pluginItemsFixture({ plugins: [hookPlugin] });
  t.after(async () => {
    await f
      .call("DELETE", `/collections/${f.collection}`, undefined, 204)
      .catch(() => undefined);
    await f.close();
  });
  capturedAssignee = f.member.id;

  // Add an @users relation field with notifyOnAssign enabled.
  await f.call(
    "POST",
    `/collections/${f.collection}/relations`,
    {
      kind: "m2o",
      name: "assignee",
      targetCollection: "@users",
      nullable: true,
    },
    201,
  );
  await f.call(
    "PUT",
    `/collections/${f.collection}/fields/assignee/presentation`,
    {
      label: "Исполнитель",
      notifyOnAssign: true,
    },
    200,
  );

  // Update item assigning member -> triggers BOTH Core assignment card and hook workflow notification.
  await f.call("PATCH", `/items/${f.collection}/1`, {
    assignee: f.member.id,
  });

  const assignments = await f.call(
    "GET",
    "/notifications?source=core&category=assignment",
    undefined,
    200,
    f.memberToken,
  );
  assert.equal(assignments.total, 1);
  assert.equal(assignments.data[0].source, "core");
  assert.equal(assignments.data[0].category, "assignment");
  assert.equal(assignments.data[0].panelId, null);
  assert.equal(assignments.data[0].card?.type, "AdaptiveCard");

  const workflows = await f.call(
    "GET",
    "/notifications?category=workflow",
    undefined,
    200,
    f.memberToken,
  );
  assert.equal(workflows.total, 1);
  assert.equal(workflows.data[0].preview, "Сработал хук обновления");
});

test("read-all supports scoped category filter and validates timestamp against PostgreSQL clock", async (t) => {
  const f = await fixture(t);
  const target = `/comments/${f.collection}/1`;
  await f.call(
    "PUT",
    `${target}/subscription`,
    { enabled: true },
    200,
    f.memberToken,
  );
  await f.call("POST", target, { body: "Обычный комментарий" }, 201);
  await f.call(
    "POST",
    target,
    { body: "Упоминание", mentionUserIds: [f.member.id] },
    201,
  );

  const list = await f.call(
    "GET",
    "/notifications",
    undefined,
    200,
    f.memberToken,
  );
  assert.equal(list.unread, 2);

  // Mark only mentions read.
  await f.call(
    "POST",
    "/notifications/read-all",
    { before: list.readBefore, category: "mention" },
    204,
    f.memberToken,
  );

  const after = await f.call(
    "GET",
    "/notifications",
    undefined,
    200,
    f.memberToken,
  );
  assert.equal(after.unread, 1);
  assert.equal(
    after.data.find((n: { category: string }) => n.category === "comment")
      .readAt,
    null,
  );
  assert.ok(
    after.data.find((n: { category: string }) => n.category === "mention")
      .readAt,
  );
});

test("notifications.changed is delivered over SSE /realtime/stream to the recipient only", async (t) => {
  const f = await fixture(t);
  let closeLive: (() => void) | null = null;
  t.after(() => {
    closeLive?.();
  });
  const url = await f.app.listen({ host: "127.0.0.1", port: 0 });
  const client = createClient({ baseUrl: url, accessToken: f.memberToken });
  const live = client.realtime.connect();
  closeLive = () => live.close();

  const received: RealtimeEvent[] = [];
  const waiters: ((event: RealtimeEvent) => void)[] = [];
  const waitFor = (
    predicate: (event: RealtimeEvent) => boolean,
    timeoutMs = 5000,
  ) =>
    new Promise<RealtimeEvent>((resolve, reject) => {
      const existing = received.find(predicate);
      if (existing) {
        resolve(existing);
        return;
      }
      const timer = setTimeout(
        () => reject(new Error("Timed out waiting for realtime event")),
        timeoutMs,
      );
      waiters.push((event) => {
        if (predicate(event)) {
          clearTimeout(timer);
          resolve(event);
        }
      });
    });

  const unsubscribe = live.subscribe(
    { kind: "page", page: "/notifications" },
    (event) => {
      received.push(event);
      for (const waiter of [...waiters]) waiter(event);
    },
  );
  t.after(unsubscribe);

  await waitFor((event) => event.type === "presence.changed");

  const createdWait = waitFor(
    (event) =>
      event.type === "notifications.changed" &&
      event.payload.reason === "created",
  );
  await f.call(
    "POST",
    `/comments/${f.collection}/1`,
    { body: "SSE live mention", mentionUserIds: [f.member.id] },
    201,
  );
  const created = await createdWait;
  assert.equal(created.type, "notifications.changed");
  if (created.type === "notifications.changed") {
    assert.equal(created.payload.userId, f.member.id);
    assert.ok(created.payload.notificationId);
  }
});
