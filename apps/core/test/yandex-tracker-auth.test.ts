import assert from "node:assert/strict";
import { constants, generateKeyPairSync, verify } from "node:crypto";
import test from "node:test";
import {
  buildTrackerAuthHeaders,
  clearIamTokenCache,
  createYandexIamJwt,
  exchangeYandexIamToken,
  parseYandexServiceAccountKey,
} from "../../../packages/plugin-yandex-tracker/server/auth/yc-iam.ts";
import {
  evaluateQueueAccess,
  filterAllowedLinks,
  isIssueAllowedForActor,
  parseQueueRules,
  sanitizeCustomFields,
} from "../../../packages/plugin-yandex-tracker/server/tracker/access.ts";

function generateTestSaKeyJson(id = "aje-test-key-1") {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  const rawJson = JSON.stringify({
    id,
    service_account_id: "aje-sa-001",
    private_key: `PLEASE DO NOT REMOVE THIS LINE! Yandex.Cloud SA Key ID <${id}>\n${pem}`,
  });
  return { rawJson, publicKey };
}

test("Yandex Cloud SA JSON key signs valid PS256 JWT and exchanges/caches IAM token with single-flight", async () => {
  clearIamTokenCache();
  const { rawJson, publicKey } = generateTestSaKeyJson("aje-key-ps256");
  const parsed = parseYandexServiceAccountKey(rawJson);
  const jwt = createYandexIamJwt(parsed.key, parsed.privateKey, 1_700_000_000);
  const parts = jwt.split(".");
  assert.equal(parts.length, 3);

  const header = JSON.parse(
    Buffer.from(parts[0], "base64url").toString("utf8"),
  );
  const payload = JSON.parse(
    Buffer.from(parts[1], "base64url").toString("utf8"),
  );
  assert.equal(header.alg, "PS256");
  assert.equal(header.kid, "aje-key-ps256");
  assert.equal(payload.iss, "aje-sa-001");
  assert.equal(payload.aud, "https://iam.api.cloud.yandex.net/iam/v1/tokens");
  assert.equal(payload.exp - payload.iat, 3600);

  const signature = Buffer.from(parts[2], "base64url");
  const ok = verify(
    "sha256",
    Buffer.from(`${parts[0]}.${parts[1]}`, "utf8"),
    {
      key: publicKey,
      padding: constants.RSA_PKCS1_PSS_PADDING,
      saltLength: 32,
    },
    signature,
  );
  assert.equal(ok, true, "PS256 JWT signature must verify with RSA public key");

  let calls = 0;
  const mockFetch: typeof fetch = async (input, init) => {
    calls += 1;
    assert.equal(
      String(input),
      "https://iam.api.cloud.yandex.net/iam/v1/tokens",
    );
    assert.equal(init?.method, "POST");
    return new Response(
      JSON.stringify({
        iamToken: `t1.iam.token.${calls}`,
        expiresAt: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  };

  // Concurrent requests share one single-flight IAM exchange.
  const [tokenA, tokenB] = await Promise.all([
    exchangeYandexIamToken(rawJson, { fetchImpl: mockFetch }),
    exchangeYandexIamToken(rawJson, { fetchImpl: mockFetch }),
  ]);
  assert.equal(tokenA, "t1.iam.token.1");
  assert.equal(tokenB, "t1.iam.token.1");
  assert.equal(calls, 1);

  // Subsequent call uses cache.
  const tokenC = await exchangeYandexIamToken(rawJson, {
    fetchImpl: mockFetch,
  });
  assert.equal(tokenC, "t1.iam.token.1");
  assert.equal(calls, 1);

  // Headers match Cloud vs Yandex 360 org types and IAM vs OAuth modes.
  const cloudHeaders = await buildTrackerAuthHeaders({
    orgType: "cloud",
    orgId: "bpf-cloud-org",
    authMode: "yc_service_account",
    credential: rawJson,
    fetchImpl: mockFetch,
  });
  assert.equal(cloudHeaders.Authorization, "Bearer t1.iam.token.1");
  assert.equal(cloudHeaders["X-Cloud-Org-ID"], "bpf-cloud-org");

  const y360Headers = await buildTrackerAuthHeaders({
    orgType: "yandex360",
    orgId: "123456",
    authMode: "oauth",
    credential: "y0_oauth_secret",
    fetchImpl: mockFetch,
  });
  assert.equal(y360Headers.Authorization, "OAuth y0_oauth_secret");
  assert.equal(y360Headers["X-Org-ID"], "123456");
});

test("queue RBAC and Confused Deputy guards block unauthorized, moved, excluded-tag, restricted-ACL, and foreign-link issues", () => {
  const rules = parseQueueRules(
    JSON.stringify([
      {
        queueKey: "dev",
        enabled: true,
        readScope: "queue",
        readPolicyIds: ["pol-dev"],
        createPolicyIds: ["pol-dev"],
        excludeTags: ["Confidential"],
        allowMcpRead: true,
        allowPluginCreate: true,
        allowedCustomFields: ["components", "queue", "access"],
      },
      {
        queueKey: "sup",
        enabled: true,
        readScope: "own_only",
        readPolicyIds: ["pol-dev"],
        createPolicyIds: ["pol-dev"],
        excludeTags: ["private"],
        allowMcpRead: false,
        allowPluginCreate: false,
      },
      {
        queueKey: "hr",
        enabled: true,
        readScope: "none",
        readPolicyIds: ["pol-dev"],
        createPolicyIds: ["pol-dev"],
      },
      {
        queueKey: "disabled_q",
        enabled: false,
        readScope: "queue",
        readPolicyIds: ["pol-dev"],
        createPolicyIds: ["pol-dev"],
      },
    ]),
  );

  assert.equal(rules.length, 4);
  const [dev, sup, hr, disabledQ] = rules;

  // Reserved Tracker fields are stripped from allowedCustomFields.
  assert.deepEqual(dev.allowedCustomFields, ["components"]);

  const member = {
    id: "u1",
    kind: "user" as const,
    policyIds: ["pol-dev"],
    superuser: false,
    email: "alice@example.test",
  };
  const superuser = {
    id: "admin",
    kind: "user" as const,
    policyIds: [],
    superuser: true,
    email: "admin@example.test",
  };

  // Disabled queue is denied even for superuser.
  assert.deepEqual(evaluateQueueAccess(disabledQ, superuser), {
    canRead: false,
    canCreate: false,
  });

  // MCP is strictly read-only and respects allowMcpRead.
  assert.deepEqual(evaluateQueueAccess(dev, member, { mcp: true }), {
    canRead: true,
    canCreate: false,
  });
  assert.deepEqual(evaluateQueueAccess(sup, member, { mcp: true }), {
    canRead: false,
    canCreate: false,
  });
  assert.deepEqual(evaluateQueueAccess(hr, member, { mcp: false }), {
    canRead: false,
    canCreate: true,
  });
  // Caller plugin respects allowPluginCreate.
  assert.deepEqual(
    evaluateQueueAccess(sup, member, { callerPlugin: "comments" }),
    { canRead: true, canCreate: false },
  );

  const aliceTracker = {
    id: "1001",
    login: "alice",
    email: "alice@example.test",
    display: "Alice",
  };

  // Moved issue (DEV-1 -> EXEC-9) fails post-fetch queue check.
  assert.equal(
    isIssueAllowedForActor(
      { key: "EXEC-9", queue: { key: "EXEC" }, tags: [] },
      dev,
      aliceTracker,
    ),
    false,
  );
  // Excluded tag fails closed (case-insensitive).
  assert.equal(
    isIssueAllowedForActor(
      { key: "DEV-2", queue: { key: "DEV" }, tags: ["CONFIDENTIAL"] },
      dev,
      aliceTracker,
    ),
    false,
  );
  // Restricted per-issue ACL fails closed unless caller is listed.
  assert.equal(
    isIssueAllowedForActor(
      {
        key: "DEV-3",
        queue: { key: "DEV" },
        access: [{ login: "ceo" }],
      },
      dev,
      aliceTracker,
    ),
    false,
  );
  // own_only allows only author/assignee/follower.
  assert.equal(
    isIssueAllowedForActor(
      {
        key: "SUP-1",
        queue: { key: "SUP" },
        assignee: { login: "bob" },
      },
      sup,
      aliceTracker,
    ),
    false,
  );
  assert.equal(
    isIssueAllowedForActor(
      {
        key: "SUP-2",
        queue: { key: "SUP" },
        followers: [{ email: "alice@example.test" }],
      },
      sup,
      aliceTracker,
    ),
    true,
  );

  // Links pointing to unauthorized queues are stripped.
  const links = filterAllowedLinks(
    [
      {
        direction: "outward",
        type: { outward: "relates" },
        object: { key: "DEV-10", display: "Safe" },
      },
      {
        direction: "outward",
        type: { outward: "relates" },
        object: { key: "EXEC-5", display: "Secret CEO" },
      },
    ],
    new Set(["DEV"]),
  );
  assert.equal(links.length, 1);
  assert.equal(links[0].key, "DEV-10");

  // sanitizeCustomFields enforces allowlist and blocks forbidden keys.
  assert.deepEqual(sanitizeCustomFields({ components: ["api"] }, dev), {
    components: ["api"],
  });
  assert.throws(
    () => sanitizeCustomFields({ secretField: "x" }, dev),
    /не разрешено/,
  );
});
