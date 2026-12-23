import "./support/require-test-database.js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import knex from "knex";
import { createApp } from "../src/app.js";
import { assistantConfigFromEnv } from "../src/assistant/config.js";
import { AssistantService } from "../src/assistant/service.js";
import { issueUserTokens } from "../src/auth/tokens.js";

test("assistant sandbox & status: availableCollectionsCount reflects MCP access and run_calculation processes owned attachments only", async (t) => {
  const db = knex({ client: "pg", connection: process.env.DATABASE_URL });
  let sandboxResult: unknown = null;
  let foreignAttemptResult: unknown = null;
  let ownerAttachmentId = "";
  let foreignMode = false;

  const config = assistantConfigFromEnv({
    OPENAI_API_KEY: "test",
    OPENAI_API_MODEL: "gpt-5",
  })!;
  const assistant = new AssistantService(
    config,
    async (_input, signal, _instructions, run) => {
      assert.ok(
        run?.tools?.definitions.some((tool) => tool.name === "run_calculation"),
        "expected run_calculation tool to be available",
      );
      if (foreignMode) {
        foreignAttemptResult = await run.tools.execute(
          "run_calculation",
          {
            code: "INPUT.table.rows.length",
            dataJson: null,
            attachmentId: ownerAttachmentId,
            sheet: null,
          },
          signal,
        );
        return { content: "Foreign blocked", truncated: false };
      }
      sandboxResult = await run.tools.execute(
        "run_calculation",
        {
          code: `
            const rows = INPUT.table.rows;
            const totalRevenue = rows.reduce((acc, r) => acc + r.Qty * r.Price, 0);
            const discounted = Math.round(totalRevenue * (1 - INPUT.data.discount) * 100) / 100;
            return { totalRevenue, discounted };
          `,
          dataJson: JSON.stringify({ discount: 0.1 }),
          attachmentId: ownerAttachmentId,
          sheet: null,
        },
        signal,
      );
      return { content: "Calculated", truncated: false };
    },
  );

  const app = createApp({
    databaseUrl: process.env.DATABASE_URL,
    logger: false,
    assistant,
  });

  const [adminUser, regularUser] = await db("asmblyr_users")
    .insert([
      { email: `${randomUUID()}@example.test`, superuser: true },
      { email: `${randomUUID()}@example.test`, superuser: false },
    ])
    .returning("id");

  const collectionName = `sandbox_col_${randomUUID().replaceAll("-", "").slice(0, 10)}`;
  let policyId = "";

  t.after(async () => {
    await db.schema.dropTableIfExists(collectionName);
    await db("asmblyr_collections").where({ name: collectionName }).delete();
    if (policyId) {
      await db("asmblyr_policies").where({ id: policyId }).delete();
    }
    await db("asmblyr_assistant_requests")
      .whereIn("user_id", [adminUser.id, regularUser.id])
      .delete();
    await db("asmblyr_assistant_turns")
      .whereIn("user_id", [adminUser.id, regularUser.id])
      .delete();
    await db("asmblyr_users")
      .whereIn("id", [adminUser.id, regularUser.id])
      .delete();
    await app.close();
    await db.destroy();
  });

  const adminAuth = {
    authorization: `Bearer ${(await issueUserTokens(db, adminUser.id)).accessToken}`,
  };
  const regularAuth = {
    authorization: `Bearer ${(await issueUserTokens(db, regularUser.id)).accessToken}`,
  };

  // Create a collection initially with mcp disabled, grant regular user read so they can call /assistant/status.
  const createCol = await app.inject({
    method: "POST",
    url: "/collections",
    headers: adminAuth,
    payload: {
      name: collectionName,
      primaryKey: { name: "id", type: "serial" },
      mcp: { enabled: false },
      fields: [{ name: "title", type: "text" }],
    },
  });
  assert.equal(createCol.statusCode, 201, createCol.body);

  const policyRes = await app.inject({
    method: "POST",
    url: "/policies",
    headers: adminAuth,
    payload: { name: `Sandbox ${collectionName}` },
  });
  policyId = policyRes.json().data.id;
  const permRes = await app.inject({
    method: "POST",
    url: "/permissions",
    headers: adminAuth,
    payload: {
      collection: collectionName,
      action: "read",
      fields: ["*"],
    },
  });
  assert.equal(permRes.statusCode, 201, permRes.body);
  const permId = permRes.json().data.id as string;
  const linkPerm = await app.inject({
    method: "PUT",
    url: `/policies/${policyId}/permissions/${permId}`,
    headers: adminAuth,
  });
  assert.equal(linkPerm.statusCode, 204, linkPerm.body);
  const linkUser = await app.inject({
    method: "PUT",
    url: `/policies/${policyId}/users`,
    headers: adminAuth,
    payload: { userIds: [regularUser.id] },
  });
  assert.equal(linkUser.statusCode, 204, linkUser.body);

  // Regular user has read grant on collectionName, but MCP is disabled -> 0 available collections.
  const statusBefore = await app.inject({
    method: "GET",
    url: "/assistant/status",
    headers: regularAuth,
  });
  assert.equal(statusBefore.statusCode, 200, statusBefore.body);
  assert.equal(statusBefore.json().data.availableCollectionsCount, 0);
  assert.equal(statusBefore.json().data.canManageCollections, false);

  const adminStatus = await app.inject({
    method: "GET",
    url: "/assistant/status",
    headers: adminAuth,
  });
  assert.equal(adminStatus.statusCode, 200);
  assert.equal(adminStatus.json().data.canManageCollections, true);

  // Enable MCP on collectionName -> availableCollectionsCount becomes 1 for regularUser.
  await db("asmblyr_collections")
    .where({ name: collectionName })
    .update({ mcp_enabled: true });
  const statusAfter = await app.inject({
    method: "GET",
    url: "/assistant/status",
    headers: regularAuth,
  });
  assert.equal(statusAfter.statusCode, 200);
  assert.equal(statusAfter.json().data.availableCollectionsCount, 1);

  // Upload CSV inline as regularUser and run calculation inside QuickJS-WASM sandbox.
  const upload = await app.inject({
    method: "POST",
    url: "/assistant/attachments",
    headers: {
      ...regularAuth,
      "content-type": "application/octet-stream",
      "x-file-name": "orders.csv",
      "x-file-type": "text/csv",
    },
    payload: Buffer.from("Item,Qty,Price\nA,2,150\nB,3,100\n"),
  });
  assert.equal(upload.statusCode, 201, upload.body);
  ownerAttachmentId = upload.json().data.id;

  const conv = await app.inject({
    method: "POST",
    url: "/assistant/conversations",
    headers: regularAuth,
    payload: {},
  });
  const conversationId = conv.json().data.id as string;

  const turn = await app.inject({
    method: "POST",
    url: "/assistant/messages",
    headers: regularAuth,
    payload: {
      conversationId,
      messageId: randomUUID(),
      content: "Calculate discounted revenue",
      attachmentIds: [ownerAttachmentId],
      context: null,
      dataAccess: { enabled: false, workspaceId: null },
    },
  });
  assert.equal(turn.statusCode, 200, turn.body);
  assert.deepEqual((sandboxResult as { ok: boolean; result: unknown }).result, {
    totalRevenue: 600,
    discounted: 540,
  });

  // Another user (even superuser) cannot read regularUser's attachment via run_calculation.
  foreignMode = true;
  const adminConv = await app.inject({
    method: "POST",
    url: "/assistant/conversations",
    headers: adminAuth,
    payload: {},
  });
  const foreignTurn = await app.inject({
    method: "POST",
    url: "/assistant/messages",
    headers: adminAuth,
    payload: {
      conversationId: adminConv.json().data.id,
      messageId: randomUUID(),
      content: "Try reading someone else's attachment",
      context: { page: "home", workspaceId: null },
      dataAccess: { enabled: true, workspaceId: null },
    },
  });
  assert.equal(foreignTurn.statusCode, 200, foreignTurn.body);
  assert.ok(
    "error" in (foreignAttemptResult as Record<string, unknown>),
    `Expected error for cross-user attachment read, got ${JSON.stringify(foreignAttemptResult)}`,
  );
});
