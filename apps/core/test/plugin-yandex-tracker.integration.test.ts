import "./support/require-test-database.js";
import assert from "node:assert/strict";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import test from "node:test";
import { defineHandler, useAsmblyr } from "@asmblyr-collaborative/kit";
import { readBody } from "h3";
import knex from "knex";
import { createApp } from "../src/app.js";
import { issueUserTokens } from "../src/auth/tokens.js";
import { IntegrationService } from "../src/integrations/service.js";
import { loadPrincipalAccess } from "../src/permissions/access.js";
import { PluginActions } from "../src/plugins/actions.js";
import { loadPlugins } from "../src/plugins/load.js";
import { localCipher } from "../src/secrets/cipher.js";
import { clearIamTokenCache } from "../../../packages/plugin-yandex-tracker/server/auth/yc-iam.ts";
import { setTrackerFetchForTests } from "../../../packages/plugin-yandex-tracker/server/tracker/client.ts";

function generateSaKeyJson() {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  return JSON.stringify({
    id: "aje-int-key-1",
    service_account_id: "aje-int-sa-1",
    private_key: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
  });
}

test("Yandex Tracker plugin: encrypted secrets + rotation, MCP read-only, Confused Deputy isolation, own_only, metadata links, idempotency, and inter-plugin invoke", async (t) => {
  clearIamTokenCache();
  const keyA = randomBytes(32).toString("base64url");
  const keyB = randomBytes(32).toString("base64url");
  let activeKey = keyA;

  const createdInTracker: Array<Record<string, unknown>> = [];
  let createdSeq = 100;

  const mockFetch: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";

    if (url.origin === "https://iam.api.cloud.yandex.net") {
      return Response.json({
        iamToken: "t1.mock.iam.token",
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      });
    }

    assert.equal(url.origin, "https://api.tracker.yandex.net");
    assert.equal(
      (init?.headers as Record<string, string>)["Authorization"],
      "Bearer t1.mock.iam.token",
    );
    assert.equal(
      (init?.headers as Record<string, string>)["X-Cloud-Org-ID"],
      "bpf-org-test",
    );

    if (method === "GET" && url.pathname === "/v2/myself") {
      return Response.json({ display: "Collaborative Robot", login: "robot" });
    }

    if (method === "GET" && url.pathname === "/v2/queues") {
      return Response.json([
        { key: "DEV", name: "Development" },
        { key: "SUP", name: "Support" },
        { key: "HR", name: "HR Requests" },
        { key: "EXEC", name: "Executive Confidential" },
      ]);
    }

    if (method === "GET" && url.pathname === "/v2/users") {
      return Response.json([
        {
          uid: "5001",
          login: "member-login",
          email: "member-tracker@example.test",
          display: "Member User",
        },
        {
          uid: "5002",
          login: "other-login",
          email: "other-tracker@example.test",
          display: "Other User",
        },
      ]);
    }

    if (method === "POST" && url.pathname === "/v2/issues/_search") {
      const body = JSON.parse(String(init?.body ?? "{}")) as { query?: string };
      const q = body.query ?? "";
      // Ensure server never passes EXEC queue in search query.
      assert.equal(
        q.includes('"EXEC"'),
        false,
        `EXEC leaked into search query: ${q}`,
      );
      return Response.json([
        {
          id: "id-dev-1",
          key: "DEV-1",
          summary: "Public dev task",
          queue: { key: "DEV" },
          status: { key: "open", display: "Открыт" },
          tags: ["collaborative"],
        },
        {
          id: "id-dev-secret",
          key: "DEV-2",
          summary: "Tagged confidential",
          queue: { key: "DEV" },
          status: { key: "open", display: "Открыт" },
          tags: ["confidential"],
        },
        {
          id: "id-sup-own",
          key: "SUP-3",
          summary: "Member own support ticket",
          queue: { key: "SUP" },
          status: { key: "open", display: "Открыт" },
          assignee: { uid: "5001", login: "member-login" },
          tags: [],
        },
        {
          id: "id-sup-foreign",
          key: "SUP-4",
          summary: "Someone else support ticket",
          queue: { key: "SUP" },
          status: { key: "open", display: "Открыт" },
          assignee: { uid: "5002", login: "other-login" },
          tags: [],
        },
      ]);
    }

    if (method === "GET" && url.pathname === "/v2/issues/DEV-99") {
      // Simulates an issue originally created in DEV and later moved into secret EXEC queue!
      return Response.json({
        id: "id-moved",
        key: "EXEC-42",
        summary: "Top management merger plan",
        queue: { key: "EXEC" },
        status: { key: "open", display: "Открыт" },
        tags: [],
      });
    }

    if (method === "GET" && url.pathname === "/v2/issues/SUP-1") {
      return Response.json({
        id: "id-sup-1",
        key: "SUP-1",
        summary: "Other user ticket",
        queue: { key: "SUP" },
        assignee: { uid: "5002", login: "other-login" },
        tags: [],
      });
    }

    if (method === "GET" && url.pathname === "/v2/issues/SUP-2") {
      return Response.json({
        id: "id-sup-2",
        key: "SUP-2",
        summary: "Confidential ticket",
        queue: { key: "SUP" },
        assignee: { uid: "5001", login: "member-login" },
        tags: ["confidential"],
      });
    }

    if (method === "GET" && url.pathname === "/v2/issues/SUP-3") {
      return Response.json({
        id: "id-sup-3",
        key: "SUP-3",
        summary: "Member own ticket",
        description: "Safe details",
        queue: { key: "SUP" },
        assignee: { uid: "5001", login: "member-login" },
        tags: [],
      });
    }

    if (method === "GET" && url.pathname === "/v2/issues/SUP-3/links") {
      return Response.json([
        {
          direction: "outward",
          type: { outward: "relates" },
          object: { key: "DEV-1", display: "Allowed linked task" },
        },
        {
          direction: "outward",
          type: { outward: "relates" },
          object: { key: "EXEC-5", display: "Secret CEO linked task" },
        },
      ]);
    }

    if (method === "POST" && url.pathname === "/v2/issues") {
      const body = JSON.parse(String(init?.body ?? "{}")) as Record<
        string,
        unknown
      >;
      createdInTracker.push(body);
      createdSeq += 1;
      const q = String(body.queue ?? "DEV");
      const key = `${q}-${createdSeq}`;
      return Response.json(
        {
          id: `tracker-id-${createdSeq}`,
          key,
          summary: String(body.summary ?? ""),
          queue: { key: q },
          status: { key: "open", display: "Открыт" },
          tags: Array.isArray(body.tags) ? body.tags : [],
        },
        { status: 201 },
      );
    }

    return new Response("Not found", { status: 404 });
  };

  setTrackerFetchForTests(mockFetch);
  t.after(() => {
    setTrackerFetchForTests(null);
    clearIamTokenCache();
  });

  const loaded = await loadPlugins(
    new URL("../../../package.json", import.meta.url),
    { sourcePlugins: true },
  );
  const tracker = loaded.find((plugin) => plugin.namespace === "tracker")!;
  assert.ok(tracker, "plugin-yandex-tracker must load from workspace");

  const companionPlugin = {
    name: "@asmblyr-collaborative/test-companion",
    namespace: "companion",
    capabilities: ["plugins.invoke"] as const,
    definition: {},
    endpoints: [
      {
        method: "POST" as const,
        path: "/companion/escalate",
        handler: defineHandler(async (event) => {
          const ctx = useAsmblyr(event);
          const body = await readBody(event);
          return ctx.plugins!.invoke("tracker", "create-issue", body);
        }),
      },
    ],
  };

  const db = knex({ client: "pg", connection: process.env.DATABASE_URL });
  const app = createApp({
    databaseUrl: process.env.DATABASE_URL,
    logger: false,
    plugins: [tracker, companionPlugin],
    integrations: {
      env: { SECRETS_LOCAL_KEY: keyA },
      cipher: (cfg) =>
        localCipher(cfg.provider === "yandex-kms" ? keyB : activeKey),
    },
  });
  await app.ready();
  t.after(async () => {
    await app.close();
    await db.destroy();
  });

  const [admin, member, outsider] = await db("asmblyr_users")
    .insert([
      {
        email: "admin-tracker@example.test",
        display_name: "Admin User",
        superuser: true,
      },
      {
        email: "member-tracker@example.test",
        display_name: "Member User",
        superuser: false,
      },
      {
        email: "outsider-tracker@example.test",
        display_name: "Outsider User",
        superuser: false,
      },
    ])
    .returning<{ id: string }[]>("id");

  const adminToken = (await issueUserTokens(db, admin.id)).accessToken;
  const memberToken = (await issueUserTokens(db, member.id)).accessToken;
  const outsiderToken = (await issueUserTokens(db, outsider.id)).accessToken;

  async function call(
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
    url: string,
    payload?: object,
    expectedStatus = 200,
    token = adminToken,
  ) {
    const res = await app.inject({
      method,
      url,
      payload,
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(
      res.statusCode,
      expectedStatus,
      `${method} ${url} -> ${res.statusCode}: ${res.body}`,
    );
    return res.statusCode === 204 ? undefined : res.json();
  }

  // Create a collection + policy for member to test sourceRecord linking and queue RBAC.
  await call(
    "POST",
    "/collections",
    {
      name: "tracker_orders",
      primaryKey: { name: "id", type: "serial" },
      fields: [{ name: "title", type: "text" }],
    },
    201,
  );
  await call("POST", "/items/tracker_orders", { title: "Order #1" }, 201);

  const policy = (
    await call("POST", "/policies", { name: "Tracker Team" }, 201)
  ).data;
  const readPerm = (
    await call(
      "POST",
      "/permissions",
      { collection: "tracker_orders", action: "read", fields: ["title"] },
      201,
    )
  ).data;
  await call(
    "PUT",
    `/policies/${policy.id}/permissions/${readPerm.id}`,
    undefined,
    204,
  );
  await call(
    "PUT",
    `/policies/${policy.id}/users/${member.id}`,
    undefined,
    204,
  );

  // 1. Save encrypted SA JSON key + allowlist queue rules via plugin settings API.
  const initialSettings = (await call("GET", "/settings/plugins/tracker")).data;
  assert.equal(initialSettings.secrets.credentials, false);

  const saKeyJson = generateSaKeyJson();
  const queueRules = [
    {
      queueKey: "DEV",
      displayName: "Development",
      enabled: true,
      readScope: "queue",
      readPolicyIds: [policy.id],
      createPolicyIds: [policy.id],
      excludeTags: ["confidential"],
      allowMcpRead: true,
      allowPluginCreate: true,
      allowedCustomFields: ["components"],
      defaultIssueType: "task",
      appendActorFooter: true,
    },
    {
      queueKey: "SUP",
      displayName: "Support",
      enabled: true,
      readScope: "own_only",
      readPolicyIds: [policy.id],
      createPolicyIds: [policy.id],
      excludeTags: ["confidential"],
      allowMcpRead: true,
      allowPluginCreate: true,
      allowedCustomFields: [],
      appendActorFooter: true,
    },
    {
      queueKey: "HR",
      displayName: "HR Requests",
      enabled: true,
      readScope: "none",
      readPolicyIds: [policy.id],
      createPolicyIds: [policy.id],
      excludeTags: [],
      allowMcpRead: false,
      allowPluginCreate: true,
      allowedCustomFields: ["components"],
      appendActorFooter: true,
    },
  ];

  const savedSettings = (
    await call("PUT", "/settings/plugins/tracker", {
      values: {
        orgType: "cloud",
        orgId: "bpf-org-test",
        authMode: "yc_service_account",
        defaultTag: "collaborative",
        queueRules: JSON.stringify(queueRules),
      },
      secrets: { credentials: saKeyJson },
      revision: initialSettings.revision,
    })
  ).data;

  // Secret value must NEVER appear in GET/PUT snapshots or plaintext DB columns.
  assert.equal(savedSettings.secrets.credentials, true);
  assert.equal(
    JSON.stringify(savedSettings).includes("BEGIN PRIVATE KEY"),
    false,
  );
  const secretRow = await db("asmblyr_plugin_setting_secrets")
    .where({
      plugin_name: "@asmblyr-collaborative/plugin-yandex-tracker",
      secret_key: "credentials",
    })
    .first();
  assert.ok(secretRow);
  assert.equal(JSON.stringify(secretRow).includes("BEGIN PRIVATE KEY"), false);

  // 2. Test encryption key rotation transparently re-encrypts plugin secrets.
  const integrationSvc = new IntegrationService(db, {
    env: { SECRETS_LOCAL_KEY: keyA },
    cipher: (cfg) =>
      localCipher(cfg.provider === "yandex-kms" ? keyB : activeKey),
  });
  const snapBefore = await integrationSvc.snapshot();
  assert.ok(snapBefore.savedSecretCount >= 1);
  await integrationSvc.save(
    "encryption",
    {
      value: {
        provider: "yandex-kms",
        keyId: "kms-key-1",
        serviceAccountId: "sa-kms-1",
      },
      revision: snapBefore.revision,
    },
    admin.id,
  );
  activeKey = keyB;

  // 3. Admin test-connection works after rotation and reports SA over-scope warning.
  await call("POST", "/tracker/admin/test-connection", {}, 403, memberToken);
  const connTest = (
    await call("POST", "/tracker/admin/test-connection", {}, 200, adminToken)
  ).data;
  assert.equal(connTest.ok, true);
  assert.equal(connTest.remoteQueueCount, 4);
  assert.equal(connTest.configuredQueueCount, 3);
  assert.equal(connTest.unscopedQueueCount, 1);
  assert.match(connTest.warning, /EXEC|allowlist|очередей/);

  // 4. Verify MCP exposes ONLY read-only Tracker tools (no create-issue!).
  const memberAccess = await loadPrincipalAccess(db, {
    id: member.id,
    kind: "user",
    superuser: false,
  });
  const mcpRegistry = new PluginActions([tracker], async () => {
    throw new Error("not executed");
  });
  const trackerTools = mcpRegistry.definitions(memberAccess);
  assert.deepEqual(trackerTools.map((tool) => tool.name).sort(), [
    "plugin_tracker__get_issue",
    "plugin_tracker__list_queues",
    "plugin_tracker__search_issues",
  ]);
  for (const tool of trackerTools) {
    assert.equal(tool.annotations?.readOnlyHint, true);
  }

  // 5. Queue RBAC, superuser allowlist bound, moved-issue guard, own_only, excludeTags, link filtering.
  const memberQueues = (
    await call(
      "POST",
      "/tracker/list-queues",
      { includeCreateOnly: true },
      200,
      memberToken,
    )
  ).data.output.queues;
  assert.deepEqual(
    memberQueues.map((q: { queueKey: string }) => q.queueKey),
    ["DEV", "SUP", "HR"],
  );
  assert.equal(memberQueues[2].canRead, false);
  assert.equal(memberQueues[2].canCreate, true);

  // Outsider sees no queues at all.
  const outsiderQueues = (
    await call(
      "POST",
      "/tracker/list-queues",
      { includeCreateOnly: true },
      200,
      outsiderToken,
    )
  ).data.output.queues;
  assert.deepEqual(outsiderQueues, []);

  // Even superuser cannot read EXEC outside allowlist.
  await call("POST", "/tracker/get-issue", { key: "EXEC-1" }, 403, adminToken);

  // Moved issue DEV-99 -> EXEC-42 returns 404 (Confused Deputy blocked!).
  await call("POST", "/tracker/get-issue", { key: "DEV-99" }, 404, memberToken);

  // own_only blocks another user's SUP-1 and excluded-tag SUP-2, allows member's SUP-3 with EXEC-5 link stripped!
  await call("POST", "/tracker/get-issue", { key: "SUP-1" }, 404, memberToken);
  await call("POST", "/tracker/get-issue", { key: "SUP-2" }, 404, memberToken);
  const ownIssue = (
    await call("POST", "/tracker/get-issue", { key: "SUP-3" }, 200, memberToken)
  ).data.output.issue;
  assert.equal(ownIssue.key, "SUP-3");
  assert.deepEqual(
    ownIssue.links.map((l: { key: string }) => l.key),
    ["DEV-1"],
  );

  // search-issues filters out confidential DEV-2 and foreign SUP-4.
  const searchRes = (
    await call(
      "POST",
      "/tracker/search-issues",
      {
        queue: null,
        text: null,
        status: null,
        assignee: null,
        createdViaCollaborative: null,
        limit: 20,
        page: 1,
      },
      200,
      memberToken,
    )
  ).data.output;
  assert.deepEqual(
    searchRes.issues.map((i: { key: string }) => i.key),
    ["DEV-1", "SUP-3"],
  );

  // create-only queue HR denies read search.
  await call(
    "POST",
    "/tracker/search-issues",
    {
      queue: "HR",
      text: null,
      status: null,
      assignee: null,
      createdViaCollaborative: null,
      limit: 10,
      page: 1,
    },
    403,
    memberToken,
  );

  // 6. Create issue in HR (create-only) with sourceRecord, customFields, metadata, and uniqueKey idempotency.
  await call(
    "POST",
    "/tracker/create-issue",
    {
      queue: "HR",
      summary: "Forbidden custom field test",
      customFields: { unapprovedField: "bad" },
    },
    403,
    memberToken,
  );

  const created = (
    await call(
      "POST",
      "/tracker/create-issue",
      {
        queue: "HR",
        summary: "Заявка на доступ",
        description: "Прошу выдать доступ к стенду",
        uniqueKey: "order:1:hr-access",
        sourceRecord: { collection: "tracker_orders", itemId: "1" },
        customFields: { components: ["it-helpdesk"] },
        metadata: { urgency: "high", ticketOrigin: "orders" },
      },
      201,
      memberToken,
    )
  ).data;
  assert.equal(created.created, true);
  assert.equal(created.issue.key, "HR-101");
  assert.equal(created.link.sourcePlugin, "direct");
  assert.equal(created.link.sourceCollection, "tracker_orders");
  assert.equal(created.link.sourceItemId, "1");
  assert.deepEqual(created.link.metadata, {
    urgency: "high",
    ticketOrigin: "orders",
  });
  assert.deepEqual(createdInTracker[0].tags, ["collaborative"]);
  assert.match(String(createdInTracker[0].description), /Member User/);
  assert.match(String(createdInTracker[0].description), /tracker_orders \/ 1/);

  // Replaying the same uniqueKey returns existing link idempotently without another Tracker POST.
  const replayed = (
    await call(
      "POST",
      "/tracker/create-issue",
      {
        queue: "HR",
        summary: "Заявка на доступ",
        uniqueKey: "order:1:hr-access",
      },
      200,
      memberToken,
    )
  ).data;
  assert.equal(replayed.created, false);
  assert.equal(replayed.issue.key, "HR-101");
  assert.equal(createdInTracker.length, 1);

  // 7. Inter-plugin invocation sets verified sourcePlugin ("companion") and enforces caller RBAC.
  const viaPlugin = (
    await call(
      "POST",
      "/companion/escalate",
      {
        queue: "DEV",
        summary: "Эскалация из companion-плагина",
        sourceRecord: { collection: "tracker_orders", itemId: "1" },
        metadata: { escalatedBy: "sla" },
      },
      200,
      memberToken,
    )
  ).data;
  assert.equal(viaPlugin.created, true);
  assert.equal(viaPlugin.link.sourcePlugin, "companion");
  assert.deepEqual(createdInTracker[1].tags, [
    "collaborative",
    "collaborative:companion",
  ]);

  // Outsider invoking the exact same companion plugin gets 403 (zero privilege escalation!).
  await call(
    "POST",
    "/companion/escalate",
    { queue: "DEV", summary: "Unauthorized escalation" },
    403,
    outsiderToken,
  );

  // 8. GET /tracker/links returns linked issues for authorized member and denies outsider.
  const memberLinks = await call(
    "GET",
    "/tracker/links?collection=tracker_orders&itemId=1",
    undefined,
    200,
    memberToken,
  );
  assert.equal(memberLinks.data.length, 2);
  await call(
    "GET",
    "/tracker/links?collection=tracker_orders&itemId=1",
    undefined,
    403,
    outsiderToken,
  );
});
