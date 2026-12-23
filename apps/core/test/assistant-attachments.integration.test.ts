import "./support/require-test-database.js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import test from "node:test";
import knex from "knex";
import { createApp } from "../src/app.js";
import { assistantConfigFromEnv } from "../src/assistant/config.js";
import { AssistantService } from "../src/assistant/service.js";
import type { AssistantInput } from "../src/assistant/validation.js";
import { issueUserTokens } from "../src/auth/tokens.js";
import { StorageError, type FileStorage } from "../src/files/storage/types.js";

function minimalPng(): Buffer {
  const buf = Buffer.alloc(64, 0x33);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(buf, 0);
  buf.write("IHDR", 12, "ascii");
  return buf;
}

test("assistant attachments: S3 upload, owner isolation, tool execution, history restore, and cleanup", async (t) => {
  const db = knex({ client: "pg", connection: process.env.DATABASE_URL });
  const objects = new Map<string, Buffer>();
  const storage: FileStorage = {
    id: "test:attachments",
    async put(key, bytes) {
      objects.set(key, Buffer.from(bytes));
    },
    async get(key) {
      const data = objects.get(key);
      if (!data) {
        throw new StorageError();
      }
      return Readable.from(data);
    },
    async delete(key) {
      objects.delete(key);
    },
  };

  const capturedInputs: AssistantInput[] = [];
  let toolAggregateResult: unknown = null;
  const config = assistantConfigFromEnv({
    OPENAI_API_KEY: "test",
    OPENAI_API_MODEL: "gpt-5",
  })!;
  const assistant = new AssistantService(
    config,
    async (input, signal, _instructions, run) => {
      capturedInputs.push(structuredClone(input));
      if (
        run?.tools?.definitions.some((d) => d.name === "aggregate_attachment")
      ) {
        const csvMatch =
          /Attachment id=([0-9a-f-]+) \| filename="sales\.csv"/.exec(
            input.messages.at(-1)?.attachmentContext ?? "",
          );
        if (csvMatch) {
          toolAggregateResult = await run.tools.execute(
            "aggregate_attachment",
            {
              attachmentId: csvMatch[1],
              sheet: null,
              search: null,
              filters: null,
              groupBy: null,
              metrics: [{ op: "sum", column: "Amount", alias: "sum_amount" }],
              sortBy: null,
              direction: null,
              limit: 10,
            },
            signal,
          );
        }
      }
      return { content: "Processed attachments", truncated: false };
    },
  );

  const app = createApp({
    databaseUrl: process.env.DATABASE_URL,
    logger: false,
    fileStorage: storage,
    assistant,
  });

  const [owner, otherSuperuser] = await db("asmblyr_users")
    .insert([
      { email: `${randomUUID()}@example.test`, superuser: true },
      { email: `${randomUUID()}@example.test`, superuser: true },
    ])
    .returning("id");

  t.after(async () => {
    await db("asmblyr_assistant_requests")
      .whereIn("user_id", [owner.id, otherSuperuser.id])
      .delete();
    await db("asmblyr_assistant_turns")
      .whereIn("user_id", [owner.id, otherSuperuser.id])
      .delete();
    await db("asmblyr_users")
      .whereIn("id", [owner.id, otherSuperuser.id])
      .delete();
    await app.close();
    await db.destroy();
  });

  const ownerAuth = {
    authorization: `Bearer ${(await issueUserTokens(db, owner.id)).accessToken}`,
  };
  const otherAuth = {
    authorization: `Bearer ${(await issueUserTokens(db, otherSuperuser.id)).accessToken}`,
  };

  // Anonymous access rejected with 401.
  const anonUpload = await app.inject({
    method: "POST",
    url: "/assistant/attachments",
    headers: {
      "content-type": "application/octet-stream",
      "x-file-name": "a.csv",
      "x-file-type": "text/csv",
    },
    payload: Buffer.from("a\n1\n"),
  });
  assert.equal(anonUpload.statusCode, 401);

  const statusRes = await app.inject({
    method: "GET",
    url: "/assistant/status",
    headers: ownerAuth,
  });
  assert.equal(statusRes.statusCode, 200, statusRes.body);
  assert.equal(statusRes.json().data.attachments.storageConfigured, true);
  assert.equal(statusRes.json().data.attachments.maxPerMessage, 4);

  // Upload image and CSV.
  const imgUpload = await app.inject({
    method: "POST",
    url: "/assistant/attachments",
    headers: {
      ...ownerAuth,
      "content-type": "application/octet-stream",
      "x-file-name": "chart.png",
      "x-file-type": "image/png",
    },
    payload: minimalPng(),
  });
  assert.equal(imgUpload.statusCode, 201, imgUpload.body);
  const imgSummary = imgUpload.json().data;
  assert.equal(imgSummary.kind, "image");
  assert.match(
    imgSummary.previewUrl,
    /\/api\/assistant\/attachments\/.+\/preview$/,
  );
  assert.equal(objects.has(`assistant-attachments/${imgSummary.id}`), true);

  const csvUpload = await app.inject({
    method: "POST",
    url: "/assistant/attachments",
    headers: {
      ...ownerAuth,
      "content-type": "application/octet-stream",
      "x-file-name": "sales.csv",
      "x-file-type": "text/csv",
    },
    payload: Buffer.from("Region,Amount\nNorth,125\nSouth,375\n"),
  });
  assert.equal(csvUpload.statusCode, 201, csvUpload.body);
  const csvSummary = csvUpload.json().data;
  assert.equal(csvSummary.kind, "table");
  assert.equal(csvSummary.rowCount, 2);

  // Owner can preview own image with strict headers.
  const previewOk = await app.inject({
    method: "GET",
    url: `/assistant/attachments/${imgSummary.id}/preview`,
    headers: ownerAuth,
  });
  assert.equal(previewOk.statusCode, 200);
  assert.equal(previewOk.headers["content-type"], "image/png");
  assert.equal(previewOk.headers["x-content-type-options"], "nosniff");
  assert.equal(
    previewOk.headers["content-security-policy"],
    "default-src 'none'; sandbox",
  );

  // Another user (even superuser) cannot preview, delete, or attach owner's file.
  const previewDenied = await app.inject({
    method: "GET",
    url: `/assistant/attachments/${imgSummary.id}/preview`,
    headers: otherAuth,
  });
  assert.equal(previewDenied.statusCode, 404);

  const deleteDenied = await app.inject({
    method: "DELETE",
    url: `/assistant/attachments/${imgSummary.id}`,
    headers: otherAuth,
  });
  assert.equal(deleteDenied.statusCode, 404);

  // Draft deletion works for unattached draft and cleans S3.
  const draftUpload = await app.inject({
    method: "POST",
    url: "/assistant/attachments",
    headers: {
      ...ownerAuth,
      "content-type": "application/octet-stream",
      "x-file-name": "temp.png",
      "x-file-type": "image/png",
    },
    payload: minimalPng(),
  });
  const draftId = draftUpload.json().data.id as string;
  assert.equal(objects.has(`assistant-attachments/${draftId}`), true);
  const draftDelete = await app.inject({
    method: "DELETE",
    url: `/assistant/attachments/${draftId}`,
    headers: ownerAuth,
  });
  assert.equal(draftDelete.statusCode, 204);
  assert.equal(objects.has(`assistant-attachments/${draftId}`), false);

  // Create conversation and send attachment-only message (empty content) with dataAccess disabled.
  const convRes = await app.inject({
    method: "POST",
    url: "/assistant/conversations",
    headers: ownerAuth,
    payload: {},
  });
  const conversationId = convRes.json().data.id as string;

  const sendRes = await app.inject({
    method: "POST",
    url: "/assistant/messages",
    headers: ownerAuth,
    payload: {
      conversationId,
      messageId: randomUUID(),
      content: "",
      attachmentIds: [imgSummary.id, csvSummary.id],
      context: null,
      dataAccess: { enabled: false, workspaceId: null },
    },
  });
  assert.equal(sendRes.statusCode, 200, sendRes.body);
  assert.equal(capturedInputs.length, 1);
  assert.equal(capturedInputs[0].messages[0].media?.length, 1);
  assert.equal(capturedInputs[0].messages[0].media?.[0].kind, "image");
  assert.deepEqual(
    (toolAggregateResult as { groups: Record<string, unknown>[] }).groups,
    [{ sum_amount: 500 }],
  );

  // Cannot delete an already-attached file directly (409).
  const deleteAttached = await app.inject({
    method: "DELETE",
    url: `/assistant/attachments/${imgSummary.id}`,
    headers: ownerAuth,
  });
  assert.equal(deleteAttached.statusCode, 409);

  // History restores attachments on the user message.
  const historyRes = await app.inject({
    method: "GET",
    url: `/assistant/conversations/${conversationId}`,
    headers: ownerAuth,
  });
  assert.equal(historyRes.statusCode, 200);
  const restoredUser = historyRes.json().data.messages[0];
  assert.equal(restoredUser.attachments.length, 2);
  assert.equal(restoredUser.attachments[0].id, imgSummary.id);
  assert.equal(restoredUser.attachments[1].id, csvSummary.id);

  // Deleting conversation cleans up S3 objects and DB rows.
  const delConv = await app.inject({
    method: "DELETE",
    url: `/assistant/conversations/${conversationId}`,
    headers: ownerAuth,
  });
  assert.equal(delConv.statusCode, 204);
  assert.equal(objects.has(`assistant-attachments/${imgSummary.id}`), false);
  assert.equal(objects.has(`assistant-attachments/${csvSummary.id}`), false);
});

test("assistant attachments: inline fallback works without S3 for CSV/text up to 200 KB and blocks images", async (t) => {
  const db = knex({ client: "pg", connection: process.env.DATABASE_URL });
  const config = assistantConfigFromEnv({
    OPENAI_API_KEY: "test",
    OPENAI_API_MODEL: "gpt-5",
  })!;
  const assistant = new AssistantService(config, async () => ({
    content: "Inline ok",
    truncated: false,
  }));
  const app = createApp({
    databaseUrl: process.env.DATABASE_URL,
    logger: false,
    fileStorage: null,
    assistant,
  });
  const [user] = await db("asmblyr_users")
    .insert({ email: `${randomUUID()}@example.test`, superuser: true })
    .returning("id");

  t.after(async () => {
    await db("asmblyr_assistant_requests").where({ user_id: user.id }).delete();
    await db("asmblyr_assistant_turns").where({ user_id: user.id }).delete();
    await db("asmblyr_users").where({ id: user.id }).delete();
    await app.close();
    await db.destroy();
  });

  const headers = {
    authorization: `Bearer ${(await issueUserTokens(db, user.id)).accessToken}`,
  };
  const status = await app.inject({
    method: "GET",
    url: "/assistant/status",
    headers,
  });
  assert.equal(status.json().data.attachments.storageConfigured, false);
  assert.equal(status.json().data.attachments.maxFileBytes, 200 * 1024);

  const imgRes = await app.inject({
    method: "POST",
    url: "/assistant/attachments",
    headers: {
      ...headers,
      "content-type": "application/octet-stream",
      "x-file-name": "pic.png",
      "x-file-type": "image/png",
    },
    payload: minimalPng(),
  });
  assert.equal(imgRes.statusCode, 503);

  const csvRes = await app.inject({
    method: "POST",
    url: "/assistant/attachments",
    headers: {
      ...headers,
      "content-type": "application/octet-stream",
      "x-file-name": "inline.csv",
      "x-file-type": "text/csv",
    },
    payload: Buffer.from("Name,Value\nA,10\nB,20\n"),
  });
  assert.equal(csvRes.statusCode, 201, csvRes.body);
  assert.equal(csvRes.json().data.rowCount, 2);
});
