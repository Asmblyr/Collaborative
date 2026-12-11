import "./support/require-test-database.js";
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import type { Knex } from "knex";
import { createLocalJWKSet, jwtVerify } from "jose";
import { oauthFixture } from "./support/oauth-provider.js";

const migration = createRequire(import.meta.url)(
  "../migrations/20261211010000_oauth_oidc_clients.cjs",
) as { up(db: Knex): Promise<void>; down(db: Knex): Promise<void> };

test("Policy-managed OIDC apps without audience emit ID token & userinfo groups and rotate refresh tokens safely", async (t) => {
  const f = await oauthFixture();
  const policyIds: string[] = [];

  async function createApp(overrides: Record<string, unknown>) {
    const created = await f.app.inject({
      method: "POST",
      url: "/oauth-apps",
      headers: f.auth,
      payload: {
        ...f.input,
        name: "Kubernetes",
        audience: "",
        scopes: ["k8s:view", "k8s:admin"],
        scopeLabels: {
          "k8s:view": "Cluster Viewer",
          "k8s:admin": "Cluster Admin",
        },
        policyManaged: true,
        allowRefreshTokens: true,
        refreshTokenTtl: 3600,
        ...overrides,
      },
    });
    assert.equal(created.statusCode, 201, created.body);
    return created.json().data as {
      application: { id: string; [key: string]: unknown };
      clientSecret?: string;
    };
  }

  async function createPolicy(
    appId: string,
    scopes: string[],
    userIds: string[],
  ) {
    const result = await f.app.inject({
      method: "POST",
      url: "/policies",
      headers: f.auth,
      payload: {
        name: `OIDC policy ${randomUUID()}`,
        permissions: [],
        userIds,
        applications: [{ appId, scopes }],
      },
    });
    assert.equal(result.statusCode, 201, result.body);
    const id = result.json().data.id as string;
    policyIds.push(id);
    return id;
  }

  async function updatePolicy(
    policyId: string,
    appId: string,
    scopes: string[],
    userIds: string[],
  ) {
    const result = await f.app.inject({
      method: "PATCH",
      url: `/policies/${policyId}`,
      headers: f.auth,
      payload: {
        name: `OIDC policy ${policyId}`,
        permissions: [],
        userIds,
        applications: [{ appId, scopes }],
      },
    });
    assert.equal(result.statusCode, 200, result.body);
  }

  async function refresh(
    clientId: string,
    refreshToken: string,
    secret?: string,
  ) {
    return f.app.inject({
      method: "POST",
      url: "/oauth/token",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
      },
      payload: new URLSearchParams({
        grant_type: "refresh_token",
        client_id: clientId,
        refresh_token: refreshToken,
        ...(secret ? { client_secret: secret } : {}),
      }).toString(),
    });
  }

  try {
    const discovery = (
      await f.app.inject({ url: "/oauth/.well-known/openid-configuration" })
    ).json();
    assert.ok(discovery.scopes_supported.includes("groups"));
    assert.ok(discovery.scopes_supported.includes("offline_access"));
    assert.ok(
      discovery.token_endpoint_auth_methods_supported.includes(
        "client_secret_post",
      ),
    );
    assert.ok(discovery.grant_types_supported.includes("refresh_token"));

    const { application: kubeApp } = await createApp({});
    const viewerPolicy = await createPolicy(
      kubeApp.id,
      ["k8s:view"],
      [f.users[0]],
    );
    await createPolicy(kubeApp.id, [], [f.users[1]]);

    const jwks = (await f.app.inject({ url: "/oauth/jwks" })).json();
    const keys = createLocalJWKSet(jwks);

    let firstRefreshToken = "";
    await t.test(
      "ID token and /userinfo include profile claims and personal groups without audience",
      async () => {
        const flow = await f.flow(
          kubeApp.id,
          "openid profile email groups offline_access",
        );
        assert.equal(flow.details.json().data.allowRefreshTokens, true);
        const consent = await flow.consent();
        assert.equal(consent.statusCode, 303, consent.body);
        const code = new URL(String(consent.headers.location)).searchParams.get(
          "code",
        )!;
        assert.ok(code);

        const token = await f.exchange(code, flow.verifier, kubeApp.id);
        assert.equal(token.statusCode, 200, token.body);
        const body = token.json();
        assert.ok(body.refresh_token, "expected refresh_token");
        firstRefreshToken = body.refresh_token;

        const idToken = await jwtVerify(body.id_token, keys, {
          issuer: f.config.issuer,
          audience: kubeApp.id,
          algorithms: ["RS256"],
        });
        assert.equal(idToken.payload.sub, f.users[0]);
        assert.equal(idToken.payload.email, `${f.users[0]}@example.test`);
        assert.equal(idToken.payload.name, "Test User");
        assert.deepEqual(idToken.payload.groups, ["k8s:view"]);

        const userinfo = await f.app.inject({
          url: "/oauth/me",
          headers: { authorization: `Bearer ${body.access_token}` },
        });
        assert.equal(userinfo.statusCode, 200, userinfo.body);
        assert.equal(userinfo.json().email, `${f.users[0]}@example.test`);
        assert.deepEqual(userinfo.json().groups, ["k8s:view"]);

        const grantRow = await f
          .db("public.asmblyr_oauth_grants")
          .orderBy("expires_at", "desc")
          .first<{ expires_at: Date }>("expires_at");
        assert.ok(grantRow);
        const remainingMs =
          new Date(grantRow.expires_at).getTime() - Date.now();
        assert.ok(
          remainingMs > 3000_000 && remainingMs <= 3605_000,
          `expected ~3600s grant expiry, got ${remainingMs}ms`,
        );

        // Sign-in only policy gets an empty groups array in ID token and /userinfo.
        const signInOnly = await f.flow(
          kubeApp.id,
          "openid profile email",
          f.otherAuth,
        );
        const signInOnlyCode = new URL(
          String((await signInOnly.consent()).headers.location),
        ).searchParams.get("code")!;
        const signInOnlyToken = await f.exchange(
          signInOnlyCode,
          signInOnly.verifier,
          kubeApp.id,
        );
        assert.equal(signInOnlyToken.statusCode, 200, signInOnlyToken.body);
        const otherIdToken = await jwtVerify(
          signInOnlyToken.json().id_token,
          keys,
          { issuer: f.config.issuer, audience: kubeApp.id },
        );
        assert.deepEqual(otherIdToken.payload.groups, []);
        const otherInfo = await f.app.inject({
          url: "/oauth/me",
          headers: {
            authorization: `Bearer ${signInOnlyToken.json().access_token}`,
          },
        });
        assert.deepEqual(otherInfo.json().groups, []);
      },
    );

    await t.test(
      "refresh rotates tokens, blocks silent escalation, drops revoked roles, and revokes grant on replay",
      async () => {
        const rotated1 = await refresh(kubeApp.id, firstRefreshToken);
        assert.equal(rotated1.statusCode, 200, rotated1.body);
        const rt2 = rotated1.json().refresh_token as string;
        assert.ok(rt2 && rt2 !== firstRefreshToken);

        // Adding k8s:admin after consent must NOT silently escalate an existing refresh grant.
        await updatePolicy(
          viewerPolicy,
          kubeApp.id,
          ["k8s:view", "k8s:admin"],
          [f.users[0]],
        );
        const rotated2 = await refresh(kubeApp.id, rt2);
        assert.equal(rotated2.statusCode, 200, rotated2.body);
        const rt3 = rotated2.json().refresh_token as string;
        const idAfterAdd = await jwtVerify(rotated2.json().id_token, keys, {
          issuer: f.config.issuer,
          audience: kubeApp.id,
        });
        assert.deepEqual(idAfterAdd.payload.groups, ["k8s:view"]);

        // Removing k8s:view immediately drops it on the next refresh.
        await updatePolicy(viewerPolicy, kubeApp.id, [], [f.users[0]]);
        const rotated3 = await refresh(kubeApp.id, rt3);
        assert.equal(rotated3.statusCode, 200, rotated3.body);
        const rt4 = rotated3.json().refresh_token as string;
        const idAfterRemove = await jwtVerify(rotated3.json().id_token, keys, {
          issuer: f.config.issuer,
          audience: kubeApp.id,
        });
        assert.deepEqual(idAfterRemove.payload.groups, []);

        // Replaying an already rotated refresh token fails AND revokes the entire grant (killing rt4).
        const replay = await refresh(kubeApp.id, firstRefreshToken);
        assert.equal(replay.statusCode, 400);
        assert.equal(replay.json().error, "invalid_grant");
        const killed = await refresh(kubeApp.id, rt4);
        assert.equal(killed.statusCode, 400);
        assert.equal(killed.json().error, "invalid_grant");
      },
    );

    await t.test(
      "policy removal and user consent revocation immediately invalidate active refresh tokens",
      async () => {
        await updatePolicy(
          viewerPolicy,
          kubeApp.id,
          ["k8s:view"],
          [f.users[0]],
        );
        const flowA = await f.flow(
          kubeApp.id,
          "openid profile email groups offline_access",
        );
        const codeA = new URL(
          String((await flowA.consent(true, { reuse: true })).headers.location),
        ).searchParams.get("code")!;
        const rtA = (await f.exchange(codeA, flowA.verifier, kubeApp.id)).json()
          .refresh_token as string;

        await updatePolicy(viewerPolicy, kubeApp.id, ["k8s:view"], []);
        const deniedAfterPolicyRemoval = await refresh(kubeApp.id, rtA);
        assert.equal(deniedAfterPolicyRemoval.statusCode, 400);
        assert.equal(deniedAfterPolicyRemoval.json().error, "invalid_grant");

        await updatePolicy(
          viewerPolicy,
          kubeApp.id,
          ["k8s:view"],
          [f.users[0]],
        );
        const flowB = await f.flow(
          kubeApp.id,
          "openid profile email groups offline_access",
        );
        const codeB = new URL(
          String((await flowB.consent(true, { reuse: true })).headers.location),
        ).searchParams.get("code")!;
        const rtB = (await f.exchange(codeB, flowB.verifier, kubeApp.id)).json()
          .refresh_token as string;

        const revoked = await f.app.inject({
          method: "DELETE",
          url: `/users/me/oauth-apps/${kubeApp.id}`,
          headers: f.auth,
        });
        assert.equal(revoked.statusCode, 204, revoked.body);
        const deniedAfterConsentRevoke = await refresh(kubeApp.id, rtB);
        assert.equal(deniedAfterConsentRevoke.statusCode, 400);
        assert.equal(deniedAfterConsentRevoke.json().error, "invalid_grant");
      },
    );

    await t.test(
      "enabling allowRefreshTokens resets saved consent; legacy PUT preserves OIDC settings",
      async () => {
        const flow = await f.flow();
        const consent = await flow.consent();
        assert.equal(consent.statusCode, 303);
        assert.equal(
          (await f.flow()).details.json().data.canReuseConsent,
          true,
        );

        const enabledRefresh = await f.app.inject({
          method: "PUT",
          url: `/oauth-apps/${f.application.id}`,
          headers: f.auth,
          payload: {
            ...f.input,
            allowRefreshTokens: true,
            refreshTokenTtl: 7200,
          },
        });
        assert.equal(enabledRefresh.statusCode, 200, enabledRefresh.body);
        assert.equal(
          (await f.flow()).details.json().data.canReuseConsent,
          false,
        );

        // Omitting the new OIDC fields on PUT preserves them.
        const legacyUpdate = await f.app.inject({
          method: "PUT",
          url: `/oauth-apps/${f.application.id}`,
          headers: f.auth,
          payload: { ...f.input, name: "Renamed app" },
        });
        assert.equal(legacyUpdate.statusCode, 200, legacyUpdate.body);
        const updatedApp = legacyUpdate.json().data.application;
        assert.equal(updatedApp.allowRefreshTokens, true);
        assert.equal(updatedApp.refreshTokenTtl, 7200);
        assert.equal(updatedApp.requirePkce, true);
      },
    );
  } finally {
    await f.db("public.asmblyr_policies").whereIn("id", policyIds).delete();
    await f.close();
  }
});

test("Confidential clients support client_secret_post and optional PKCE, while public clients always enforce PKCE", async () => {
  const f = await oauthFixture();
  const policyIds: string[] = [];
  try {
    const badPublic = await f.app.inject({
      method: "POST",
      url: "/oauth-apps",
      headers: f.auth,
      payload: {
        ...f.input,
        name: "Bad public",
        clientType: "public",
        requirePkce: false,
      },
    });
    assert.equal(badPublic.statusCode, 400);

    const created = await f.app.inject({
      method: "POST",
      url: "/oauth-apps",
      headers: f.auth,
      payload: {
        ...f.input,
        name: "OpenBao",
        clientType: "confidential",
        audience: "",
        scopes: ["openbao:admin"],
        scopeLabels: { "openbao:admin": "OpenBao Admin" },
        policyManaged: true,
        allowRefreshTokens: false,
        requirePkce: false,
      },
    });
    assert.equal(created.statusCode, 201, created.body);
    const { application, clientSecret } = created.json().data as {
      application: { id: string; requirePkce: boolean };
      clientSecret: string;
    };
    assert.equal(application.requirePkce, false);
    assert.ok(clientSecret);

    const policyRes = await f.app.inject({
      method: "POST",
      url: "/policies",
      headers: f.auth,
      payload: {
        name: `OpenBao policy ${randomUUID()}`,
        permissions: [],
        userIds: [f.users[0]],
        applications: [{ appId: application.id, scopes: ["openbao:admin"] }],
      },
    });
    assert.equal(policyRes.statusCode, 201, policyRes.body);
    policyIds.push(policyRes.json().data.id);

    // Authorize WITHOUT code_challenge / code_challenge_method.
    const query = new URLSearchParams({
      client_id: application.id,
      redirect_uri: f.input.redirectUris[0],
      response_type: "code",
      scope: "openid profile email groups",
      state: "bao-state",
      nonce: "bao-nonce",
    });
    const jar = new Map<string, string>();
    const remember = (res: Awaited<ReturnType<typeof f.app.inject>>) => {
      const sc = res.headers["set-cookie"];
      for (const c of !sc ? [] : Array.isArray(sc) ? sc : [sc]) {
        const [pair] = c.split(";");
        const i = pair.indexOf("=");
        jar.set(pair.slice(0, i), pair.slice(i + 1));
      }
    };
    const cookies = () => [...jar].map(([k, v]) => `${k}=${v}`).join("; ");

    const start = await f.app.inject({ url: `/oauth/auth?${query}` });
    remember(start);
    assert.equal(start.statusCode, 303, start.body);
    const uid = new URL(String(start.headers.location)).pathname
      .split("/")
      .at(-1)!;
    const details = await f.app.inject({
      url: `/oauth-interactions/${uid}`,
      headers: { ...f.auth, cookie: cookies() },
    });
    assert.equal(details.statusCode, 200, details.body);

    const decision = await f.app.inject({
      method: "POST",
      url: `/oauth-interactions/${uid}`,
      headers: { ...f.auth, cookie: cookies() },
      payload: {
        approve: true,
        userId: f.users[0],
        serviceScopes: ["openbao:admin"],
      },
    });
    assert.equal(decision.statusCode, 200, decision.body);
    const resumeUrl = new URL(decision.json().data.redirectTo);
    const resumed = await f.app.inject({
      url: resumeUrl.pathname + resumeUrl.search,
      headers: { cookie: cookies() },
    });
    assert.equal(resumed.statusCode, 303, resumed.body);
    const code = new URL(String(resumed.headers.location)).searchParams.get(
      "code",
    )!;
    assert.ok(code);

    // Wrong secret via client_secret_post is rejected.
    const badAuth = await f.app.inject({
      method: "POST",
      url: "/oauth/token",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      payload: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: application.id,
        client_secret: "wrong-secret",
        code,
        redirect_uri: f.input.redirectUris[0],
      }).toString(),
    });
    assert.equal(badAuth.statusCode, 401);
    assert.equal(badAuth.json().error, "invalid_client");

    // Valid client_secret_post exchange WITHOUT PKCE succeeds.
    const token = await f.app.inject({
      method: "POST",
      url: "/oauth/token",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      payload: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: application.id,
        client_secret: clientSecret,
        code,
        redirect_uri: f.input.redirectUris[0],
      }).toString(),
    });
    assert.equal(token.statusCode, 200, token.body);
    assert.equal(token.json().refresh_token, undefined);

    const jwks = (await f.app.inject({ url: "/oauth/jwks" })).json();
    const verified = await jwtVerify(
      token.json().id_token,
      createLocalJWKSet(jwks),
      { issuer: f.config.issuer, audience: application.id },
    );
    assert.equal(verified.payload.email, `${f.users[0]}@example.test`);
    assert.deepEqual(verified.payload.groups, ["openbao:admin"]);

    // Confidential app with default requirePkce=true still rejects missing PKCE.
    const strictCreated = await f.app.inject({
      method: "POST",
      url: "/oauth-apps",
      headers: f.auth,
      payload: {
        ...f.input,
        name: "Strict Confidential",
        clientType: "confidential",
        audience: "",
        scopes: [],
      },
    });
    assert.equal(strictCreated.statusCode, 201);
    const strictId = strictCreated.json().data.application.id;
    const strictQuery = new URLSearchParams({
      client_id: strictId,
      redirect_uri: f.input.redirectUris[0],
      response_type: "code",
      scope: "openid profile email",
      state: "strict-state",
    });
    const missingPkce = await f.app.inject({
      url: `/oauth/auth?${strictQuery}`,
    });
    assert.match(String(missingPkce.headers.location), /error=invalid_request/);

    // Legacy PUT omitting policyManaged on a non-policy app still rejects scopes without audience.
    const badLegacy = await f.app.inject({
      method: "PUT",
      url: `/oauth-apps/${f.application.id}`,
      headers: f.auth,
      payload: { ...f.input, audience: "", scopes: ["some:scope"] },
    });
    assert.equal(badLegacy.statusCode, 400);
  } finally {
    await f.db("public.asmblyr_policies").whereIn("id", policyIds).delete();
    await f.close();
  }
});

test("OIDC client migration preserves legacy defaults and refuses destructive rollback", async () => {
  const f = await oauthFixture();
  try {
    await f.db.transaction(async (trx) => {
      await migration.down(trx);
      await migration.up(trx);
      const row = await trx("public.asmblyr_oauth_apps")
        .where({ id: f.application.id })
        .first();
      assert.equal(row.allow_refresh_tokens, false);
      assert.equal(row.refresh_token_ttl, 43200);
      assert.equal(row.require_pkce, true);
    });

    await f
      .db("public.asmblyr_oauth_apps")
      .where({ id: f.application.id })
      .update({ allow_refresh_tokens: true });
    await assert.rejects(
      f.db.transaction((trx) => migration.down(trx)),
      /Cannot discard configured OIDC client settings/,
    );

    await f
      .db("public.asmblyr_oauth_apps")
      .where({ id: f.application.id })
      .update({
        allow_refresh_tokens: false,
        policy_managed: true,
        audience: "",
      });
    await assert.rejects(
      f.db.transaction((trx) => migration.down(trx)),
      /Cannot discard configured OIDC client settings/,
    );
  } finally {
    await f.close();
  }
});
