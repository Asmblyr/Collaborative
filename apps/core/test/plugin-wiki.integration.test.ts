import "./support/require-test-database.js";
import assert from "node:assert/strict";
import test from "node:test";
import knex from "knex";
import { createApp } from "../src/app.js";
import { issueUserTokens } from "../src/auth/tokens.js";
import { loadPlugins } from "../src/plugins/load.js";

test("Wiki plugin: space RBAC, draft privacy, tree/reparenting, conflicts, revisions/restore, search, and live data block permission isolation", async (t) => {
  const loaded = await loadPlugins(
    new URL("../../../package.json", import.meta.url),
    { sourcePlugins: true },
  );
  const wiki = loaded.find((plugin) => plugin.namespace === "wiki");
  assert.ok(wiki, "plugin-wiki must load from workspace");

  const db = knex({ client: "pg", connection: process.env.DATABASE_URL });
  const app = createApp({
    databaseUrl: process.env.DATABASE_URL,
    logger: false,
    plugins: [wiki],
  });
  await app.ready();
  t.after(async () => {
    await app.close();
    await db.destroy();
  });

  const [admin, editor, reader, outsider] = await db("asmblyr_users")
    .insert([
      {
        email: "admin-wiki@example.test",
        display_name: "Admin Wiki",
        superuser: true,
      },
      {
        email: "editor-wiki@example.test",
        display_name: "Editor Wiki",
        superuser: false,
      },
      {
        email: "reader-wiki@example.test",
        display_name: "Reader Wiki",
        superuser: false,
      },
      {
        email: "outsider-wiki@example.test",
        display_name: "Outsider Wiki",
        superuser: false,
      },
    ])
    .returning<{ id: string }[]>("id");

  const adminToken = (await issueUserTokens(db, admin.id)).accessToken;
  const editorToken = (await issueUserTokens(db, editor.id)).accessToken;
  const readerToken = (await issueUserTokens(db, reader.id)).accessToken;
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

  // Create policies for Wiki spaces and live data blocks.
  const editorPolicy = (
    await call("POST", "/policies", { name: "Wiki Editors" }, 201)
  ).data;
  const readerPolicy = (
    await call("POST", "/policies", { name: "Wiki Readers" }, 201)
  ).data;
  await call(
    "PUT",
    `/policies/${editorPolicy.id}/users/${editor.id}`,
    undefined,
    204,
  );
  await call(
    "PUT",
    `/policies/${readerPolicy.id}/users/${reader.id}`,
    undefined,
    204,
  );

  // Non-superuser cannot create spaces.
  await call(
    "POST",
    "/wiki/spaces",
    { title: "Unauthorized Space", visibility: "authenticated" },
    403,
    editorToken,
  );

  // Admin creates public (authenticated) space and restricted space.
  const publicSpace = (
    await call(
      "POST",
      "/wiki/spaces",
      {
        title: "База знаний",
        visibility: "authenticated",
        editPolicyIds: [editorPolicy.id],
      },
      200,
      adminToken,
    )
  ).data;
  assert.equal(publicSpace.slug, "baza-znanii");

  const restrictedSpace = (
    await call(
      "POST",
      "/wiki/spaces",
      {
        title: "Секретный раздел",
        visibility: "restricted",
        readPolicyIds: [readerPolicy.id],
        editPolicyIds: [editorPolicy.id],
      },
      200,
      adminToken,
    )
  ).data;

  // Outsider sees only the authenticated space.
  const outsiderSpaces = (
    await call("GET", "/wiki/spaces", undefined, 200, outsiderToken)
  ).data;
  assert.deepEqual(
    outsiderSpaces.spaces.map((s: { id: string }) => s.id),
    [publicSpace.id],
  );
  assert.equal(outsiderSpaces.canCreateSpace, false);

  await call(
    "GET",
    `/wiki/tree?spaceId=${restrictedSpace.id}`,
    undefined,
    404,
    outsiderToken,
  );

  // Reader sees both spaces but cannot create/edit pages.
  const readerSpaces = (
    await call("GET", "/wiki/spaces", undefined, 200, readerToken)
  ).data;
  assert.equal(readerSpaces.spaces.length, 2);
  await call(
    "POST",
    "/wiki/pages",
    { spaceId: publicSpace.id, title: "Nope" },
    403,
    readerToken,
  );

  // Editor creates root page (draft) and child page (published).
  const rootPage = (
    await call(
      "POST",
      "/wiki/pages",
      {
        spaceId: publicSpace.id,
        title: "Руководство по релизам",
        contentMd: "Черновик с ключевым словом алмаз.",
        status: "draft",
      },
      200,
      editorToken,
    )
  ).data;
  assert.equal(rootPage.version, 1);

  const childPage = (
    await call(
      "POST",
      "/wiki/pages",
      {
        spaceId: publicSpace.id,
        parentId: rootPage.id,
        title: "Чек-лист деплоя",
        contentMd: "Проверьте миграции и бэкапы.",
        status: "published",
      },
      200,
      editorToken,
    )
  ).data;
  assert.equal(childPage.parentId, rootPage.id);

  // Reader cannot read or search drafts.
  await call("GET", `/wiki/pages/${rootPage.id}`, undefined, 404, readerToken);
  const draftSearch = (
    await call("GET", "/wiki/search?q=алмаз", undefined, 200, readerToken)
  ).data;
  assert.equal(draftSearch.length, 0);

  // Reader can search published pages.
  const pubSearch = (
    await call("GET", "/wiki/search?q=бэкапы", undefined, 200, readerToken)
  ).data;
  assert.equal(pubSearch.length, 1);
  assert.equal(pubSearch[0].pageId, childPage.id);

  // Cannot create parent cycle (rootPage parentId -> childPage).
  await call(
    "PATCH",
    `/wiki/pages/${rootPage.id}`,
    { parentId: childPage.id },
    400,
    editorToken,
  );

  // Update rootPage -> v2, then stale expectedVersion -> 409 conflict.
  const updatedRoot = (
    await call(
      "PATCH",
      `/wiki/pages/${rootPage.id}`,
      {
        title: "Руководство по релизам v2",
        contentMd: "Обновлённый текст инструкции.",
        status: "published",
        expectedVersion: 1,
      },
      200,
      editorToken,
    )
  ).data;
  assert.equal(updatedRoot.version, 2);

  await call(
    "PATCH",
    `/wiki/pages/${rootPage.id}`,
    { contentMd: "Устаревшая правка", expectedVersion: 1 },
    409,
    editorToken,
  );

  // Check revision history and restore v1 -> v3.
  const revisions = (
    await call(
      "GET",
      `/wiki/pages/${rootPage.id}/revisions`,
      undefined,
      200,
      editorToken,
    )
  ).data;
  assert.equal(revisions.length, 2);
  const v1Revision = revisions.find(
    (r: { version: number }) => r.version === 1,
  );
  assert.ok(v1Revision);

  const restored = (
    await call(
      "POST",
      `/wiki/pages/${rootPage.id}/restore`,
      { revisionId: v1Revision.id },
      200,
      editorToken,
    )
  ).data;
  assert.equal(restored.version, 3);
  assert.equal(restored.title, "Руководство по релизам");

  // Cannot delete non-empty space.
  await call("DELETE", `/wiki/spaces/${publicSpace.id}`, undefined, 409);

  // Deleting rootPage reparents childPage to null (preserves child).
  await call(
    "DELETE",
    `/wiki/pages/${rootPage.id}`,
    undefined,
    200,
    editorToken,
  );
  const survivingChild = (
    await call(
      "GET",
      `/wiki/pages/${childPage.id}`,
      undefined,
      200,
      readerToken,
    )
  ).data;
  assert.equal(survivingChild.parentId, null);

  // --- Live Data Blocks Security & Permission Isolation ---
  await call(
    "POST",
    "/collections",
    {
      name: "wiki_incidents",
      primaryKey: { name: "id", type: "serial" },
      fields: [
        { name: "title", type: "text" },
        { name: "secret_note", type: "text" },
        { name: "scope", type: "text" },
      ],
    },
    201,
  );
  await call(
    "POST",
    "/items/wiki_incidents",
    { title: "Public Incident", secret_note: "TOP_SECRET_1", scope: "public" },
    201,
  );
  await call(
    "POST",
    "/items/wiki_incidents",
    {
      title: "Private Incident",
      secret_note: "TOP_SECRET_2",
      scope: "private",
    },
    201,
  );

  // Grant readerPolicy access ONLY to public rows and title/scope (NOT secret_note).
  const incidentPerm = (
    await call(
      "POST",
      "/permissions",
      {
        collection: "wiki_incidents",
        action: "read",
        fields: ["title", "scope"],
        rowFilter: {
          logic: "and",
          children: [
            {
              field: "scope",
              op: "eq",
              value: { kind: "literal", value: "public" },
            },
          ],
        },
      },
      201,
    )
  ).data;
  await call(
    "PUT",
    `/policies/${readerPolicy.id}/permissions/${incidentPerm.id}`,
    undefined,
    204,
  );

  // KPI block returns total=1 for reader (row-filtered) and total=2 for admin.
  const readerKpi = (
    await call(
      "POST",
      "/wiki/blocks/query",
      {
        kind: "kpi",
        config: { title: "Инциденты", collection: "wiki_incidents" },
      },
      200,
      readerToken,
    )
  ).data;
  assert.equal(readerKpi.total, "1");

  const adminKpi = (
    await call(
      "POST",
      "/wiki/blocks/query",
      {
        kind: "kpi",
        config: { title: "Инциденты", collection: "wiki_incidents" },
      },
      200,
      adminToken,
    )
  ).data;
  assert.equal(adminKpi.total, "2");

  // Table block returns only permitted row and omits secret_note for reader.
  const readerTable = (
    await call(
      "POST",
      "/wiki/blocks/query",
      {
        kind: "table",
        config: { collection: "wiki_incidents", limit: 10 },
      },
      200,
      readerToken,
    )
  ).data;
  assert.equal(readerTable.rows.length, 1);
  assert.equal(readerTable.rows[0].title, "Public Incident");
  assert.equal("secret_note" in readerTable.rows[0], false);

  // Outsider with no grants gets 403.
  await call(
    "POST",
    "/wiki/blocks/query",
    {
      kind: "table",
      config: { collection: "wiki_incidents", limit: 10 },
    },
    403,
    outsiderToken,
  );

  // System and plugin internal collections are always blocked, even for superuser.
  await call(
    "POST",
    "/wiki/blocks/query",
    {
      kind: "table",
      config: { collection: "asmblyr_users", limit: 5 },
    },
    403,
    adminToken,
  );
  await call(
    "POST",
    "/wiki/blocks/query",
    {
      kind: "table",
      config: { collection: "plugin_wiki_pages", limit: 5 },
    },
    403,
    adminToken,
  );
});
