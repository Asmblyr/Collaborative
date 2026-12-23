import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { SecretError } from "../src/secrets/cipher.js";
import {
  openbaoBootstrapConfigured,
  openbaoTokenProvider,
  resolveOpenBaoAuthMethod,
} from "../src/secrets/openbao-auth.js";
import { openbaoTransitCipher } from "../src/secrets/openbao-transit.js";
import {
  environmentLocked,
  environmentValues,
} from "../src/integrations/environment.js";
import { IntegrationProviders } from "../src/integrations/providers.js";
import { encryptionChanged } from "../src/integrations/types.js";
import { valueInput } from "../src/integrations/validation.js";

test("openbaoTransitCipher encrypts/decrypts with associated_data AAD, namespace, and key rotation versions", async () => {
  const requests: {
    url: string;
    init: RequestInit;
    body: Record<string, unknown>;
  }[] = [];
  let keyVersion = 1;
  const store = new Map<string, { plaintext: string; aad: string }>();

  const exchange: typeof fetch = async (url, init) => {
    const body = JSON.parse(String(init?.body ?? "{}")) as Record<
      string,
      unknown
    >;
    requests.push({ url: String(url), init: init!, body });
    const headers = init?.headers as Record<string, string>;
    assert.equal(headers["x-vault-token"], "transit-static-token");
    assert.equal(headers["x-vault-namespace"], "team-a/prod");

    if (String(url).endsWith("/encrypt/quorum-secrets")) {
      assert.equal(Object.hasOwn(body, "context"), false);
      const ciphertext = `vault:v${keyVersion}:${Buffer.from(String(body.plaintext)).toString("hex")}`;
      store.set(ciphertext, {
        plaintext: String(body.plaintext),
        aad: String(body.associated_data),
      });
      return Response.json({
        data: { ciphertext, key_version: keyVersion },
      });
    }

    if (String(url).endsWith("/decrypt/quorum-secrets")) {
      const record = store.get(String(body.ciphertext));
      if (!record || record.aad !== String(body.associated_data)) {
        return Response.json(
          { errors: ["cipher: message authentication failed"] },
          { status: 400 },
        );
      }
      return Response.json({ data: { plaintext: record.plaintext } });
    }

    return new Response("not found", { status: 404 });
  };

  const auth = openbaoTokenProvider(
    {
      addr: "https://openbao.internal:8200/",
      method: "token",
      token: "transit-static-token",
      namespace: "team-a/prod",
    },
    exchange,
  );
  const cipher = openbaoTransitCipher(
    {
      addr: "https://openbao.internal:8200/",
      mount: "custom/transit",
      key: "quorum-secrets",
      namespace: "team-a/prod",
    },
    auth,
    exchange,
  );

  const encryptedV1 = await cipher.encrypt("super-secret", "slot/a");
  assert.equal(encryptedV1.provider, "openbao-transit");
  assert.equal(encryptedV1.keyId, "team-a/prod/custom/transit/quorum-secrets");
  assert.equal(encryptedV1.keyVersion, "1");
  assert.match(encryptedV1.data, /^vault:v1:/);
  assert.equal(
    requests[0].url,
    "https://openbao.internal:8200/v1/custom/transit/encrypt/quorum-secrets",
  );
  assert.equal(requests[0].init.redirect, "error");
  assert.equal(
    requests[0].body.associated_data,
    Buffer.from("slot/a").toString("base64"),
  );

  keyVersion = 2;
  const encryptedV2 = await cipher.encrypt("next-secret", "slot/b");
  assert.equal(encryptedV2.keyVersion, "2");
  assert.match(encryptedV2.data, /^vault:v2:/);

  assert.equal(await cipher.decrypt(encryptedV1, "slot/a"), "super-secret");
  assert.equal(await cipher.decrypt(encryptedV2, "slot/b"), "next-secret");

  await assert.rejects(cipher.decrypt(encryptedV1, "wrong/slot"), SecretError);
  await assert.rejects(
    cipher.decrypt({ ...encryptedV1, keyId: "transit/other-key" }, "slot/a"),
    SecretError,
  );
  await assert.rejects(
    cipher.decrypt({ ...encryptedV1, provider: "yandex-kms" }, "slot/a"),
    SecretError,
  );
});

test("openbaoTokenProvider kubernetes auth caches tokens, refreshes before expiry, and retries once on 403", async (t) => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "quorum-openbao-"));
  t.after(() => rm(tempDir, { recursive: true, force: true }));

  const jwtFile = path.join(tempDir, "jwt");
  await writeFile(jwtFile, "projected-k8s-jwt-token\n", "utf8");

  let clock = 1_000_000;
  let logins = 0;
  let encryptCalls = 0;
  let rejectToken = "";
  let rejectAll = false;

  const exchange: typeof fetch = async (url, init) => {
    const body = JSON.parse(String(init?.body ?? "{}")) as Record<
      string,
      string
    >;

    if (String(url).endsWith("/v1/auth/k8s-prod/login")) {
      assert.equal(body.role, "quorum-core");
      assert.equal(body.jwt, "projected-k8s-jwt-token");
      logins += 1;
      return Response.json({
        auth: {
          client_token: `k8s-client-token-${logins}`,
          lease_duration: 300,
        },
      });
    }

    if (String(url).endsWith("/v1/transit/encrypt/quorum")) {
      encryptCalls += 1;
      const token = (init?.headers as Record<string, string>)["x-vault-token"];
      if (rejectAll || token === rejectToken) {
        return new Response(`permission denied for ${token}`, { status: 403 });
      }
      return Response.json({
        data: { ciphertext: "vault:v1:abc123", key_version: 1 },
      });
    }

    return new Response("unexpected", { status: 500 });
  };

  const auth = openbaoTokenProvider(
    {
      addr: "https://openbao.svc:8200",
      method: "kubernetes",
      authMount: "k8s-prod",
      authRole: "quorum-core",
      jwtFile,
    },
    exchange,
    () => clock,
  );
  const cipher = openbaoTransitCipher(
    { addr: "https://openbao.svc:8200", key: "quorum" },
    auth,
    exchange,
  );

  // Concurrent calls share a single login request (single-flight)
  await Promise.all([
    cipher.encrypt("one", "ctx-1"),
    cipher.encrypt("two", "ctx-2"),
  ]);
  assert.equal(logins, 1);
  assert.equal(encryptCalls, 2);

  // Token stays cached before proactive refresh margin (300s - 60s = 240s)
  clock += 200_000;
  await cipher.encrypt("three", "ctx-3");
  assert.equal(logins, 1);

  // Token refreshes proactively after passing 240s window
  clock += 50_000;
  await cipher.encrypt("four", "ctx-4");
  assert.equal(logins, 2);

  // On 403, invalidates token, logs in once more, and succeeds
  rejectToken = "k8s-client-token-2";
  const retried = await cipher.encrypt("five", "ctx-5");
  assert.equal(retried.data, "vault:v1:abc123");
  assert.equal(logins, 3);

  // Persistent 403 fails safely after a single refresh retry without leaking token
  rejectAll = true;
  const loginsBeforeFailure = logins;
  await assert.rejects(
    async () => {
      await cipher.encrypt("six", "ctx-6");
    },
    (error: Error) =>
      error instanceof SecretError &&
      !error.message.includes("k8s-client-token"),
  );
  assert.equal(logins, loginsBeforeFailure + 1);
});

test("openbaoTokenProvider supports token-file reload on 403 and approle login", async (t) => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "quorum-openbao-auth-"));
  t.after(() => rm(tempDir, { recursive: true, force: true }));

  const tokenFile = path.join(tempDir, "agent-token");
  await writeFile(tokenFile, "rotated-token-1", "utf8");

  let calls = 0;
  const fileExchange: typeof fetch = async (_url, init) => {
    calls += 1;
    const token = (init?.headers as Record<string, string>)["x-vault-token"];
    if (token === "rotated-token-1") {
      await writeFile(tokenFile, "rotated-token-2", "utf8");
      return new Response("expired", { status: 403 });
    }
    assert.equal(token, "rotated-token-2");
    return Response.json({
      data: { ciphertext: "vault:v1:xyz", key_version: 1 },
    });
  };

  const fileAuth = openbaoTokenProvider(
    {
      addr: "http://127.0.0.1:8200",
      method: "token-file",
      tokenFile,
    },
    fileExchange,
  );
  const fileCipher = openbaoTransitCipher(
    { addr: "http://127.0.0.1:8200", key: "app-key" },
    fileAuth,
    fileExchange,
  );
  const encrypted = await fileCipher.encrypt("secret", "ctx");
  assert.equal(encrypted.data, "vault:v1:xyz");
  assert.equal(calls, 2);

  // AppRole auth
  const roleIdFile = path.join(tempDir, "role-id");
  const secretIdFile = path.join(tempDir, "secret-id");
  await writeFile(roleIdFile, "my-role-id", "utf8");
  await writeFile(secretIdFile, "my-secret-id", "utf8");

  const approleExchange: typeof fetch = async (url, init) => {
    const body = JSON.parse(String(init?.body ?? "{}")) as Record<
      string,
      string
    >;
    if (String(url).endsWith("/v1/auth/approle/login")) {
      assert.equal(body.role_id, "my-role-id");
      assert.equal(body.secret_id, "my-secret-id");
      return Response.json({
        auth: { client_token: "approle-token", lease_duration: 120 },
      });
    }
    const token = (init?.headers as Record<string, string>)["x-vault-token"];
    assert.equal(token, "approle-token");
    return Response.json({
      data: { ciphertext: "vault:v1:approle", key_version: 1 },
    });
  };

  const approleAuth = openbaoTokenProvider(
    {
      addr: "https://vault.example.test",
      method: "approle",
      roleIdFile,
      secretIdFile,
    },
    approleExchange,
  );
  const approleCipher = openbaoTransitCipher(
    { addr: "https://vault.example.test", key: "app-key" },
    approleAuth,
    approleExchange,
  );
  assert.equal(
    (await approleCipher.encrypt("secret", "ctx")).data,
    "vault:v1:approle",
  );
});

test("openbao-transit validation, env lock semantics, URL safety, and change detection", () => {
  // Bootstrap addr/auth does not lock admin UI, matching YC_OIDC_TOKEN_FILE behavior
  assert.equal(
    environmentLocked(
      {
        SECRETS_TRANSIT_ADDR: "https://openbao.svc:8200",
        SECRETS_TRANSIT_AUTH_METHOD: "kubernetes",
      },
      "encryption",
    ),
    false,
  );
  assert.equal(
    openbaoBootstrapConfigured({
      SECRETS_TRANSIT_ADDR: "https://openbao.svc:8200",
      SECRETS_TRANSIT_AUTH_METHOD: "kubernetes",
    }),
    true,
  );
  // Plain HTTP rejected for non-loopback
  assert.equal(
    openbaoBootstrapConfigured({
      SECRETS_TRANSIT_ADDR: "http://openbao.example.com:8200",
      SECRETS_TRANSIT_TOKEN: "dev-token",
    }),
    false,
  );
  // Loopback HTTP allowed for local dev/testing
  assert.equal(
    openbaoBootstrapConfigured({
      SECRETS_TRANSIT_ADDR: "http://127.0.0.1:8200",
      SECRETS_TRANSIT_TOKEN: "dev-token",
    }),
    true,
  );
  assert.equal(
    resolveOpenBaoAuthMethod({ SECRETS_TRANSIT_TOKEN_FILE: "/run/token" }),
    "token-file",
  );

  // Locking env variables match yandex-kms semantics
  const lockedEnv = {
    SECRETS_PROVIDER: "openbao-transit",
    SECRETS_TRANSIT_ADDR: "https://openbao.svc:8200",
    SECRETS_TRANSIT_MOUNT: "transit-prod",
    SECRETS_TRANSIT_KEY: "quorum-secrets",
    SECRETS_TRANSIT_NAMESPACE: "ns1",
    SECRETS_TRANSIT_AUTH_MOUNT: "k8s",
    SECRETS_TRANSIT_AUTH_ROLE: "quorum",
  };
  assert.equal(environmentLocked(lockedEnv, "encryption"), true);
  assert.deepEqual(environmentValues(lockedEnv).encryption, {
    provider: "openbao-transit",
    keyId: "",
    serviceAccountId: "",
    transitMount: "transit-prod",
    transitKey: "quorum-secrets",
    transitNamespace: "ns1",
    transitAuthMount: "k8s",
    transitAuthRole: "quorum",
  });

  // Orphan Transit lock var without SECRETS_PROVIDER fails closed
  const orphanProviders = new IntegrationProviders({
    env: { SECRETS_TRANSIT_KEY: "quorum-secrets" },
  });
  assert.throws(
    () =>
      orphanProviders.cipher({
        provider: "local",
        keyId: "",
        serviceAccountId: "",
      }),
    { code: "integration_configuration_invalid" },
  );

  // Input validation rejects missing transitKey and path traversal
  assert.throws(
    () =>
      valueInput("encryption", {
        provider: "openbao-transit",
        keyId: "",
        serviceAccountId: "",
        transitKey: "",
      }),
    { code: "integration_value_invalid" },
  );
  assert.throws(
    () =>
      valueInput("encryption", {
        provider: "openbao-transit",
        keyId: "",
        serviceAccountId: "",
        transitMount: "../secret",
        transitKey: "quorum-secrets",
      }),
    { code: "integration_value_invalid" },
  );

  // Backward-compatible 3-field local input still validates
  const localParsed = valueInput("encryption", {
    provider: "local",
    keyId: "",
    serviceAccountId: "",
  });
  assert.equal(localParsed.provider, "local");

  // encryptionChanged detects Transit key/mount/namespace shifts
  assert.equal(
    encryptionChanged(
      {
        provider: "openbao-transit",
        transitMount: "",
        transitKey: "key-a",
      },
      {
        provider: "openbao-transit",
        transitMount: "transit",
        transitKey: "key-a",
      },
    ),
    false,
  );
  assert.equal(
    encryptionChanged(
      {
        provider: "openbao-transit",
        transitMount: "transit",
        transitKey: "key-a",
      },
      {
        provider: "openbao-transit",
        transitMount: "transit",
        transitKey: "key-b",
      },
    ),
    true,
  );
});
