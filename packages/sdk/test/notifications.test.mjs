import assert from "node:assert/strict";
import test from "node:test";
import { createClient, ApiError } from "../dist/index.js";

test("notification client preserves read snapshot and encodes an ID within its own path", async () => {
  const calls = [];
  const snapshot = {
    data: [],
    unread: 0,
    total: 0,
    readBefore: "2026-10-05T00:00:00.000Z",
  };
  const client = createClient({
    baseUrl: "/api",
    fetch: async (url, init) => {
      calls.push({ url, method: init.method, body: init.body });
      return init.method === "GET"
        ? Response.json(snapshot)
        : new Response(null, { status: 204 });
    },
  });
  const result = await client.notifications.list(100);
  assert.deepEqual(result, snapshot);
  await client.notifications.read("unsafe/id?#");
  await client.notifications.readAll(result.readBefore);
  assert.deepEqual(calls, [
    { url: "/api/notifications?limit=100", method: "GET", body: undefined },
    {
      url: "/api/notifications/unsafe%2Fid%3F%23/read",
      method: "POST",
      body: "{}",
    },
    {
      url: "/api/notifications/read-all",
      method: "POST",
      body: JSON.stringify({ before: snapshot.readBefore }),
    },
  ]);
  const denied = createClient({
    baseUrl: "/api",
    fetch: async () =>
      Response.json({ message: "Permission denied" }, { status: 403 }),
  });
  await assert.rejects(denied.notifications.list(), ApiError);
});

test("notification client supports list filters, scoped readAll, and executeAction", async () => {
  const calls = [];
  const client = createClient({
    baseUrl: "/api",
    fetch: async (url, init) => {
      calls.push({ url, method: init.method, body: init.body });
      if (url.includes("/actions/")) {
        return Response.json({
          status: "ok",
          message: "Done",
          notification: null,
        });
      }
      if (init.method === "GET") {
        return Response.json({
          data: [],
          unread: 0,
          total: 0,
          readBefore: "2026-11-28T00:00:00.000Z",
        });
      }
      return new Response(null, { status: 204 });
    },
  });

  await client.notifications.list({
    limit: 25,
    unreadOnly: true,
    category: "mention",
    source: "comments",
  });
  await client.notifications.readAll({
    before: "2026-11-28T00:00:00.000Z",
    category: "mention",
  });
  const outcome = await client.notifications.executeAction(
    "n-1",
    "quick_reply",
    { reply: "Hello" },
  );
  assert.equal(outcome.status, "ok");
  assert.equal(outcome.message, "Done");
  assert.deepEqual(calls, [
    {
      url: "/api/notifications?limit=25&unreadOnly=true&category=mention&source=comments",
      method: "GET",
      body: undefined,
    },
    {
      url: "/api/notifications/read-all",
      method: "POST",
      body: JSON.stringify({
        before: "2026-11-28T00:00:00.000Z",
        category: "mention",
      }),
    },
    {
      url: "/api/notifications/n-1/actions/quick_reply",
      method: "POST",
      body: JSON.stringify({ inputs: { reply: "Hello" } }),
    },
  ]);
});

test("notification client manages channel preferences and Web Push subscriptions", async () => {
  const calls = [];
  const client = createClient({
    baseUrl: "/api",
    fetch: async (url, init) => {
      calls.push({ url, method: init.method, body: init.body });
      if (init.method === "DELETE") {
        return new Response(null, { status: 204 });
      }
      return Response.json({ ok: true });
    },
  });

  await client.notifications.getPreferences();
  await client.notifications.updatePreferences({ hidePreview: true });
  await client.notifications.pushConfig();
  await client.notifications.listPushSubscriptions();
  await client.notifications.subscribePush({
    endpoint: "https://fcm.googleapis.com/fcm/send/abc",
    keys: { p256dh: "k1", auth: "a1" },
    deviceLabel: "Chrome",
  });
  await client.notifications.testPush("sub-1");
  await client.notifications.unsubscribePush("sub-1");

  assert.deepEqual(
    calls.map((c) => `${c.method} ${c.url}`),
    [
      "GET /api/notifications/preferences",
      "PUT /api/notifications/preferences",
      "GET /api/notifications/push/config",
      "GET /api/notifications/push/subscriptions",
      "POST /api/notifications/push/subscriptions",
      "POST /api/notifications/push/test",
      "DELETE /api/notifications/push/subscriptions/sub-1",
    ],
  );
});
