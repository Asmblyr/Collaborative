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
