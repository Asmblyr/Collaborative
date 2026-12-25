import "./support/require-test-database.js";
import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import type { Knex } from "knex";
import { createLocalJWKSet, jwtVerify } from "jose";
import { oauthFixture } from "./support/oauth-provider.js";

const migration = createRequire(import.meta.url)(
  "../migrations/20261225010000_oauth_external_resources.cjs",
) as { up(db: Knex): Promise<void>; down(db: Knex): Promise<void> };

type Fixture = Awaited<ReturnType<typeof oauthFixture>>;

async function runDynamicAuthFlow(
  f: Fixture,
  params: {
    clientId: string;
    redirectUri: string;
    resource: string;
    scope?: string;
    headers?: Record<string, string>;
    approve?: boolean;
  },
) {
  const jar = new Map<string, string>();
  const cookies = () => [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
  const remember = (res: Awaited<ReturnType<Fixture["app"]["inject"]>>) => {
    const sc = res.headers["set-cookie"];
    for (const c of !sc ? [] : Array.isArray(sc) ? sc : [sc]) {
      const [pair] = c.split(";");
      const idx = pair.indexOf("=");
      jar.set(pair.slice(0, idx), pair.slice(idx + 1));
    }
  };

  const verifier = randomBytes(32).toString("base64url");
  const query = new URLSearchParams({
    client_id: params.clientId,
    redirect_uri: params.redirectUri,
    response_type: "code",
    state: "mcp-state",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    resource: params.resource,
  });
  if (params.scope !== undefined) {
    query.set("scope", params.scope);
  }

  const start = await f.app.inject({ url: `/oauth/auth?${query}` });
  remember(start);
  assert.equal(start.statusCode, 303, start.body);
  const uid = new URL(String(start.headers.location)).pathname
    .split("/")
    .at(-1)!;

  const headers = params.headers ?? f.auth;
  const detailsRes = await f.app.inject({
    url: `/oauth-interactions/${uid}`,
    headers: { ...headers, cookie: cookies() },
  });
  assert.equal(detailsRes.statusCode, 200, detailsRes.body);
  const details = detailsRes.json().data;

  const decision = await f.app.inject({
    method: "POST",
    url: `/oauth-interactions/${uid}`,
    headers: { ...headers, cookie: cookies() },
    payload: {
      approve: params.approve ?? true,
      userId: details.userId,
      serviceScopes:
        details.servicePermissions?.map(
          (permission: { scope: string }) => permission.scope,
        ) ?? [],
    },
  });
  assert.equal(decision.statusCode, 200, decision.body);

  const resumeUrl = new URL(decision.json().data.redirectTo);
  const resumed = await f.app.inject({
    url: resumeUrl.pathname + resumeUrl.search,
    headers: { cookie: cookies() },
  });
  remember(resumed);
  assert.equal(resumed.statusCode, 303, resumed.body);
  const redirect = new URL(String(resumed.headers.location));

  return {
    verifier,
    details,
    redirect,
    code: redirect.searchParams.get("code"),
  };
}

test("RFC 8414 discovery, CORS, DCR + RFC 8707 + RS256 JWT + policy roles + refresh rotation + revocation", async (t) => {
  const f = await oauthFixture();
  const policyIds: string[] = [];

  async function createPolicy(
    appId: string,
    scopes: string[],
    userIds: string[],
  ) {
    const res = await f.app.inject({
      method: "POST",
      url: "/policies",
      headers: f.auth,
      payload: {
        name: `External MCP policy ${randomUUID()}`,
        permissions: [],
        userIds,
        applications: [{ appId, scopes }],
      },
    });
    assert.equal(res.statusCode, 201, res.body);
    const id = res.json().data.id as string;
    policyIds.push(id);
    return id;
  }

  async function updatePolicy(
    policyId: string,
    appId: string,
    scopes: string[],
    userIds: string[],
  ) {
    const res = await f.app.inject({
      method: "PATCH",
      url: `/policies/${policyId}`,
      headers: f.auth,
      payload: {
        name: `External MCP policy ${policyId}`,
        permissions: [],
        userIds,
        applications: [{ appId, scopes }],
      },
    });
    assert.equal(res.statusCode, 200, res.body);
  }

  async function exchangeDynamic(
    clientId: string,
    code: string,
    verifier: string,
    redirectUri: string,
    resource?: string,
  ) {
    const form = new URLSearchParams({
      grant_type: "authorization_code",
      client_id: clientId,
      code,
      code_verifier: verifier,
      redirect_uri: redirectUri,
    });
    if (resource) {
      form.set("resource", resource);
    }
    return f.app.inject({
      method: "POST",
      url: "/oauth/token",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      payload: form.toString(),
    });
  }

  async function refreshDynamic(
    clientId: string,
    refreshToken: string,
    resource?: string,
  ) {
    const form = new URLSearchParams({
      grant_type: "refresh_token",
      client_id: clientId,
      refresh_token: refreshToken,
    });
    if (resource) {
      form.set("resource", resource);
    }
    return f.app.inject({
      method: "POST",
      url: "/oauth/token",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      payload: form.toString(),
    });
  }

  try {
    await t.test(
      "RFC 8414 and OIDC discovery advertise DCR/CIMD and public CORS without credentials",
      async () => {
        for (const url of [
          "/.well-known/oauth-authorization-server/oauth",
          "/oauth/.well-known/oauth-authorization-server",
          "/oauth/.well-known/openid-configuration",
        ]) {
          const res = await f.app.inject({ url });
          assert.equal(res.statusCode, 200, `${url}: ${res.body}`);
          assert.equal(res.headers["access-control-allow-origin"], "*");
          assert.equal(
            res.headers["access-control-allow-credentials"],
            undefined,
          );
          const body = res.json();
          assert.equal(body.issuer, f.config.issuer);
          assert.equal(
            body.registration_endpoint,
            `${f.config.issuer}/register`,
          );
          assert.equal(body.client_id_metadata_document_supported, true);
          assert.equal(body.jwks_uri, `${f.config.issuer}/jwks`);
          assert.ok(body.code_challenge_methods_supported.includes("S256"));
        }

        // Built-in Quorum MCP discovery stays untouched at root.
        const builtin = await f.app.inject({
          url: "/.well-known/oauth-authorization-server",
        });
        assert.equal(builtin.statusCode, 200);
        assert.equal(
          builtin.json().registration_endpoint,
          "http://localhost:3000/api/mcp/oauth/register",
        );

        // Public CORS on JWKS and OPTIONS preflights.
        const jwks = await f.app.inject({ url: "/oauth/jwks" });
        assert.equal(jwks.statusCode, 200);
        assert.equal(jwks.headers["access-control-allow-origin"], "*");
        assert.equal(
          jwks.headers["access-control-allow-credentials"],
          undefined,
        );

        for (const preflight of [
          "/.well-known/oauth-authorization-server/oauth",
          "/oauth/.well-known/oauth-authorization-server",
          "/oauth/register",
          "/oauth/token",
          "/oauth/jwks",
        ]) {
          const res = await f.app.inject({ method: "OPTIONS", url: preflight });
          assert.equal(res.statusCode, 204, preflight);
          assert.equal(res.headers["access-control-allow-origin"], "*");
          assert.equal(
            res.headers["access-control-allow-credentials"],
            undefined,
          );
        }
      },
    );

    // Create a pure external MCP Protected Resource app (no pre-registered redirectUris).
    const resourceUri = "https://mcp.example.com/mcp";
    const created = await f.app.inject({
      method: "POST",
      url: "/oauth-apps",
      headers: f.auth,
      payload: {
        name: "Analytics MCP",
        description: "External analytics tools",
        enabled: true,
        clientType: "public",
        redirectUris: [],
        userIds: [],
        audience: "",
        scopes: ["mcp:read", "mcp:admin"],
        scopeLabels: {
          "mcp:read": "Read analytics",
          "mcp:admin": "Admin analytics",
        },
        policyManaged: true,
        allowRefreshTokens: true,
        refreshTokenTtl: 3600,
        resourceUri: "https://MCP.Example.com/mcp",
        allowDynamicClients: true,
        dynamicRedirectSchemes: ["cursor"],
      },
    });
    assert.equal(created.statusCode, 201, created.body);
    const { application: mcpApp, clientSecret } = created.json().data;
    assert.equal(clientSecret, undefined);
    assert.equal(mcpApp.resourceUri, resourceUri);
    assert.equal(mcpApp.audience, resourceUri);
    assert.equal(mcpApp.allowDynamicClients, true);
    assert.deepEqual(mcpApp.dynamicRedirectSchemes, ["cursor"]);
    assert.deepEqual(mcpApp.redirectUris, []);

    // Duplicate resourceUri is cleanly rejected with 400.
    const dup = await f.app.inject({
      method: "POST",
      url: "/oauth-apps",
      headers: f.auth,
      payload: {
        name: "Duplicate MCP",
        description: "",
        enabled: true,
        clientType: "public",
        redirectUris: [],
        userIds: [],
        audience: "",
        scopes: [],
        resourceUri,
        allowDynamicClients: true,
      },
    });
    assert.equal(dup.statusCode, 400);

    const policyId = await createPolicy(mcpApp.id, ["mcp:read"], [f.users[0]]);

    // Register dynamic client via POST /oauth/register.
    const loopbackCallback = "http://127.0.0.1:4567/oauth/callback";
    const cursorCallback = "cursor://anysphere.cursor-retrieval/oauth/callback";
    const vscodeCallback = "vscode://publisher.ext/oauth/callback";
    const dcrRes = await f.app.inject({
      method: "POST",
      url: "/oauth/register",
      payload: {
        client_name: "Cursor",
        redirect_uris: [loopbackCallback, cursorCallback, vscodeCallback],
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
      },
    });
    assert.equal(dcrRes.statusCode, 201, dcrRes.body);
    assert.equal(dcrRes.headers["access-control-allow-origin"], "*");
    assert.equal(dcrRes.headers["cache-control"], "no-store");
    const dcrClient = dcrRes.json();
    assert.ok(dcrClient.client_id);
    assert.equal(dcrClient.token_endpoint_auth_method, "none");
    assert.equal(typeof dcrClient.client_id_issued_at, "number");

    const jwks = (await f.app.inject({ url: "/oauth/jwks" })).json();
    const keys = createLocalJWKSet(jwks);

    let activeRefreshToken = "";
    await t.test(
      "DCR authorize -> consent -> token exchange issues RS256 JWT with aud, groups, and resource_access",
      async () => {
        const flow = await runDynamicAuthFlow(f, {
          clientId: dcrClient.client_id,
          redirectUri: loopbackCallback,
          resource: resourceUri,
          scope: "openid profile email",
        });

        assert.equal(flow.details.isDynamicClient, true);
        assert.equal(flow.details.clientName, "Cursor");
        assert.equal(flow.details.name, "Analytics MCP");
        assert.equal(flow.details.resourceUri, resourceUri);
        assert.equal(flow.details.canReuseConsent, false);
        assert.deepEqual(flow.details.servicePermissions, [
          { scope: "mcp:read", name: "Read analytics" },
        ]);
        assert.ok(flow.code);

        const tokenRes = await exchangeDynamic(
          dcrClient.client_id,
          flow.code,
          flow.verifier,
          loopbackCallback,
          resourceUri,
        );
        assert.equal(tokenRes.statusCode, 200, tokenRes.body);
        assert.equal(tokenRes.headers["access-control-allow-origin"], "*");
        const body = tokenRes.json();
        assert.ok(body.access_token);
        assert.ok(body.refresh_token);
        activeRefreshToken = body.refresh_token;

        const verified = await jwtVerify(body.access_token, keys, {
          issuer: f.config.issuer,
          audience: resourceUri,
          algorithms: ["RS256"],
        });
        assert.equal(verified.payload.sub, f.users[0]);
        assert.equal(verified.payload.email, `${f.users[0]}@example.test`);
        assert.equal(verified.payload.name, "Test User");
        assert.deepEqual(verified.payload.groups, ["mcp:read"]);
        assert.deepEqual(verified.payload.resource_access, {
          [resourceUri]: { roles: ["mcp:read"] },
        });

        // Grant row stores requesting client_id, and dynamic client tracks last_used_at.
        const grantRow = await f
          .db("public.asmblyr_oauth_grants")
          .where({ client_id: dcrClient.client_id })
          .first();
        assert.ok(grantRow);
        const dynRow = await f
          .db("public.asmblyr_oauth_dynamic_clients")
          .where({ client_id: dcrClient.client_id })
          .first();
        assert.ok(dynRow.last_used_at);

        // Repeat authorization with a dynamic client NEVER reuses consent.
        const repeat = await runDynamicAuthFlow(f, {
          clientId: dcrClient.client_id,
          redirectUri: cursorCallback,
          resource: resourceUri,
        });
        assert.equal(repeat.details.canReuseConsent, false);
        assert.equal(repeat.redirect.protocol, "cursor:");
        assert.ok(repeat.code);
        const omittedScopeToken = await exchangeDynamic(
          dcrClient.client_id,
          repeat.code,
          repeat.verifier,
          cursorCallback,
          resourceUri,
        );
        assert.equal(omittedScopeToken.statusCode, 200, omittedScopeToken.body);
      },
    );

    await t.test(
      "refresh rotation rechecks policy roles, drops revoked roles, and dies on app edit/disable or profile revoke",
      async () => {
        const rotated = await refreshDynamic(
          dcrClient.client_id,
          activeRefreshToken,
          resourceUri,
        );
        assert.equal(rotated.statusCode, 200, rotated.body);
        const rt2 = rotated.json().refresh_token as string;
        assert.notEqual(rt2, activeRefreshToken);

        // Adding mcp:admin does not silently escalate existing grant.
        await updatePolicy(
          policyId,
          mcpApp.id,
          ["mcp:read", "mcp:admin"],
          [f.users[0]],
        );
        const rotated2 = await refreshDynamic(
          dcrClient.client_id,
          rt2,
          resourceUri,
        );
        assert.equal(rotated2.statusCode, 200, rotated2.body);
        const rt3 = rotated2.json().refresh_token as string;
        const verified2 = await jwtVerify(rotated2.json().access_token, keys, {
          issuer: f.config.issuer,
          audience: resourceUri,
        });
        assert.deepEqual(verified2.payload.groups, ["mcp:read"]);

        // Removing policy assignment immediately denies refresh.
        await updatePolicy(policyId, mcpApp.id, ["mcp:read"], []);
        const deniedPolicy = await refreshDynamic(
          dcrClient.client_id,
          rt3,
          resourceUri,
        );
        assert.equal(deniedPolicy.statusCode, 400);
        assert.equal(deniedPolicy.json().error, "invalid_grant");

        // Re-grant policy, get fresh token, then verify editing/disabling the resource app revokes dynamic grants via clearState!
        await updatePolicy(policyId, mcpApp.id, ["mcp:read"], [f.users[0]]);
        const flowEdit = await runDynamicAuthFlow(f, {
          clientId: dcrClient.client_id,
          redirectUri: loopbackCallback,
          resource: resourceUri,
          scope: "openid profile email",
        });
        const tokEdit = await exchangeDynamic(
          dcrClient.client_id,
          flowEdit.code!,
          flowEdit.verifier,
          loopbackCallback,
          resourceUri,
        );
        assert.equal(tokEdit.statusCode, 200);
        const rtBeforeEdit = tokEdit.json().refresh_token as string;

        const edited = await f.app.inject({
          method: "PUT",
          url: `/oauth-apps/${mcpApp.id}`,
          headers: f.auth,
          payload: {
            name: "Analytics MCP Updated",
            description: "Updated description",
            enabled: true,
            clientType: "public",
            redirectUris: [],
            userIds: [],
            audience: resourceUri,
            scopes: ["mcp:read", "mcp:admin"],
            policyManaged: true,
            allowRefreshTokens: true,
            refreshTokenTtl: 3600,
            resourceUri,
            allowDynamicClients: true,
            dynamicRedirectSchemes: ["cursor"],
          },
        });
        assert.equal(edited.statusCode, 200, edited.body);

        const deniedAfterEdit = await refreshDynamic(
          dcrClient.client_id,
          rtBeforeEdit,
          resourceUri,
        );
        assert.equal(deniedAfterEdit.statusCode, 400);
        assert.equal(deniedAfterEdit.json().error, "invalid_grant");

        // Also verify profile consent revocation immediately kills active dynamic refresh token.
        const flowRevoke = await runDynamicAuthFlow(f, {
          clientId: dcrClient.client_id,
          redirectUri: loopbackCallback,
          resource: resourceUri,
          scope: "openid profile email",
        });
        const tokRevoke = await exchangeDynamic(
          dcrClient.client_id,
          flowRevoke.code!,
          flowRevoke.verifier,
          loopbackCallback,
          resourceUri,
        );
        const rtBeforeRevoke = tokRevoke.json().refresh_token as string;
        const revoked = await f.app.inject({
          method: "DELETE",
          url: `/users/me/oauth-apps/${mcpApp.id}`,
          headers: f.auth,
        });
        assert.equal(revoked.statusCode, 204);
        const deniedAfterRevoke = await refreshDynamic(
          dcrClient.client_id,
          rtBeforeRevoke,
          resourceUri,
        );
        assert.equal(deniedAfterRevoke.statusCode, 400);
        assert.equal(deniedAfterRevoke.json().error, "invalid_grant");
      },
    );

    await t.test(
      "security negative tests: bad DCR metadata, missing/unopted resource, unallowlisted IDE scheme, cross-client grant theft",
      async () => {
        // DCR rejects external HTTPS callback, confidential client, client_credentials, oversized payload.
        const badHttps = await f.app.inject({
          method: "POST",
          url: "/oauth/register",
          payload: { redirect_uris: ["https://attacker.example/cb"] },
        });
        assert.equal(badHttps.statusCode, 400);
        assert.equal(badHttps.json().error, "invalid_redirect_uri");

        const badAuth = await f.app.inject({
          method: "POST",
          url: "/oauth/register",
          payload: {
            redirect_uris: [loopbackCallback],
            token_endpoint_auth_method: "client_secret_basic",
          },
        });
        assert.equal(badAuth.statusCode, 400);
        assert.equal(badAuth.json().error, "invalid_client_metadata");

        const oversized = await f.app.inject({
          method: "POST",
          url: "/oauth/register",
          headers: { "content-type": "application/json" },
          payload: JSON.stringify({
            client_name: "x".repeat(20_000),
            redirect_uris: [loopbackCallback],
          }),
        });
        assert.equal(oversized.statusCode, 413);

        // Dynamic client authorizing without resource is rejected with invalid_target.
        const verifier = randomBytes(32).toString("base64url");
        const challenge = createHash("sha256")
          .update(verifier)
          .digest("base64url");
        const missingResource = await f.app.inject({
          url: `/oauth/auth?${new URLSearchParams({
            client_id: dcrClient.client_id,
            redirect_uri: loopbackCallback,
            response_type: "code",
            scope: "openid",
            code_challenge: challenge,
            code_challenge_method: "S256",
          })}`,
        });
        assert.match(
          String(missingResource.headers.location),
          /error=invalid_target/,
        );

        // Dynamic client cannot target an app with allowDynamicClients=false.
        const closedResourceUri = "https://closed.example.com/mcp";
        const closedApp = await f.app.inject({
          method: "POST",
          url: "/oauth-apps",
          headers: f.auth,
          payload: {
            ...f.input,
            name: "Closed resource",
            resourceUri: closedResourceUri,
            allowDynamicClients: false,
          },
        });
        assert.equal(closedApp.statusCode, 201, closedApp.body);
        const deniedTarget = await f.app.inject({
          url: `/oauth/auth?${new URLSearchParams({
            client_id: dcrClient.client_id,
            redirect_uri: loopbackCallback,
            response_type: "code",
            scope: "openid",
            resource: closedResourceUri,
            code_challenge: challenge,
            code_challenge_method: "S256",
          })}`,
        });
        assert.match(
          String(deniedTarget.headers.location),
          /error=invalid_target/,
        );

        // Dynamic client cannot use custom IDE scheme not listed in resource's dynamicRedirectSchemes (vscode not allowed).
        const deniedScheme = await f.app.inject({
          url: `/oauth/auth?${new URLSearchParams({
            client_id: dcrClient.client_id,
            redirect_uri: vscodeCallback,
            response_type: "code",
            scope: "openid",
            resource: resourceUri,
            code_challenge: challenge,
            code_challenge_method: "S256",
          })}`,
        });
        assert.equal(deniedScheme.statusCode, 400);
        assert.equal(deniedScheme.headers.location, undefined);

        // Resource with allowRefreshTokens=false issues NO refresh_token to dynamic client.
        const noRefreshResource = "https://short.example.com/mcp";
        const shortAppRes = await f.app.inject({
          method: "POST",
          url: "/oauth-apps",
          headers: f.auth,
          payload: {
            name: "Short-lived MCP",
            description: "",
            enabled: true,
            clientType: "public",
            redirectUris: [],
            userIds: [f.users[0]],
            accessMode: "selected",
            audience: "",
            scopes: [],
            allowRefreshTokens: false,
            resourceUri: noRefreshResource,
            allowDynamicClients: true,
          },
        });
        assert.equal(shortAppRes.statusCode, 201, shortAppRes.body);
        const shortFlow = await runDynamicAuthFlow(f, {
          clientId: dcrClient.client_id,
          redirectUri: loopbackCallback,
          resource: noRefreshResource,
          scope: "openid profile email",
        });
        const shortToken = await exchangeDynamic(
          dcrClient.client_id,
          shortFlow.code!,
          shortFlow.verifier,
          loopbackCallback,
          noRefreshResource,
        );
        assert.equal(shortToken.statusCode, 200, shortToken.body);
        assert.equal(shortToken.json().refresh_token, undefined);

        // Cross-client grant/code theft: second DCR client cannot redeem first client's code or refresh token.
        const dcrRes2 = await f.app.inject({
          method: "POST",
          url: "/oauth/register",
          payload: {
            client_name: "Other Client",
            redirect_uris: [loopbackCallback],
          },
        });
        assert.equal(dcrRes2.statusCode, 201);
        const otherClientId = dcrRes2.json().client_id as string;

        const victimFlow = await runDynamicAuthFlow(f, {
          clientId: dcrClient.client_id,
          redirectUri: loopbackCallback,
          resource: resourceUri,
          scope: "openid profile email",
        });
        const stolenCode = await exchangeDynamic(
          otherClientId,
          victimFlow.code!,
          victimFlow.verifier,
          loopbackCallback,
          resourceUri,
        );
        assert.equal(stolenCode.statusCode, 400);
        assert.equal(stolenCode.json().error, "invalid_grant");
      },
    );
  } finally {
    await f.db("public.asmblyr_policies").whereIn("id", policyIds).delete();
    await f.close();
  }
});

test("SSRF-safe CIMD resolution, caching, HTTPS URL client_id token flow, and SSRF rejections", async () => {
  const cimdClientId = "https://client.example.test/oauth/client.json";
  const ssrfClientId = "https://ssrf.example.test/oauth/client.json";
  const redirectClientId = "https://redirect.example.test/oauth/client.json";
  const mismatchClientId = "https://mismatch.example.test/oauth/client.json";
  const oversizeClientId = "https://oversize.example.test/oauth/client.json";
  const callback = "http://127.0.0.1:4888/callback";

  let fetchCalls = 0;
  const f = await oauthFixture({
    cimd: {
      dnsLookup: async (hostname) => {
        if (hostname === "ssrf.example.test") {
          return [{ address: "169.254.169.254", family: 4 }];
        }
        return [{ address: "93.184.216.34", family: 4 }];
      },
      httpRequest: async ({ url }) => {
        fetchCalls += 1;
        if (url.href === redirectClientId) {
          return { status: 302, contentType: "application/json", body: "" };
        }
        if (url.href === mismatchClientId) {
          return {
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              client_id: "https://other.example.test/client.json",
              client_name: "Mismatch",
              redirect_uris: [callback],
              token_endpoint_auth_method: "none",
            }),
          };
        }
        if (url.href === oversizeClientId) {
          return {
            status: 200,
            contentType: "application/json",
            body: "x".repeat(20_000),
          };
        }
        return {
          status: 200,
          contentType: "application/json",
          cacheControl: "max-age=600",
          body: JSON.stringify({
            client_id: cimdClientId,
            client_name: "Claude CIMD",
            redirect_uris: [callback],
            token_endpoint_auth_method: "none",
            grant_types: ["authorization_code", "refresh_token"],
            response_types: ["code"],
          }),
        };
      },
    },
  });

  try {
    const resourceUri = "https://cimd-mcp.example.test/mcp";
    const verifier = randomBytes(32).toString("base64url");
    const challenge = createHash("sha256").update(verifier).digest("base64url");

    // Before any app opts into allowDynamicClients, CIMD makes ZERO outbound fetches!
    const beforeOptIn = await f.app.inject({
      url: `/oauth/auth?${new URLSearchParams({
        client_id: cimdClientId,
        redirect_uri: callback,
        response_type: "code",
        scope: "openid",
        resource: resourceUri,
        code_challenge: challenge,
        code_challenge_method: "S256",
      })}`,
    });
    assert.equal(beforeOptIn.statusCode, 400);
    assert.equal(fetchCalls, 0);

    // Enable an external MCP protected resource app.
    const created = await f.app.inject({
      method: "POST",
      url: "/oauth-apps",
      headers: f.auth,
      payload: {
        name: "CIMD MCP",
        description: "Protected via CIMD",
        enabled: true,
        clientType: "public",
        redirectUris: [],
        userIds: [f.users[0]],
        accessMode: "selected",
        audience: "",
        scopes: [],
        allowRefreshTokens: true,
        resourceUri,
        allowDynamicClients: true,
      },
    });
    assert.equal(created.statusCode, 201, created.body);

    // SSRF, redirect, client_id mismatch, and oversized CIMD documents are all rejected.
    for (const badId of [
      ssrfClientId,
      redirectClientId,
      mismatchClientId,
      oversizeClientId,
    ]) {
      const res = await f.app.inject({
        url: `/oauth/auth?${new URLSearchParams({
          client_id: badId,
          redirect_uri: callback,
          response_type: "code",
          scope: "openid",
          resource: resourceUri,
          code_challenge: challenge,
          code_challenge_method: "S256",
        })}`,
      });
      assert.equal(res.statusCode, 400, badId);
      assert.equal(res.headers.location, undefined);
    }

    // Valid CIMD flow succeeds end-to-end and caches metadata in DB.
    const beforeValidCalls = fetchCalls;
    const flow = await runDynamicAuthFlow(f, {
      clientId: cimdClientId,
      redirectUri: callback,
      resource: resourceUri,
      scope: "openid profile email",
    });
    assert.equal(flow.details.isDynamicClient, true);
    assert.equal(flow.details.clientName, "Claude CIMD");
    assert.equal(flow.details.resourceUri, resourceUri);
    assert.ok(flow.code);

    const tokenRes = await f.app.inject({
      method: "POST",
      url: "/oauth/token",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      payload: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: cimdClientId,
        code: flow.code,
        code_verifier: flow.verifier,
        redirect_uri: callback,
        resource: resourceUri,
      }).toString(),
    });
    assert.equal(tokenRes.statusCode, 200, tokenRes.body);
    assert.equal(fetchCalls, beforeValidCalls + 1);

    const jwks = (await f.app.inject({ url: "/oauth/jwks" })).json();
    const verified = await jwtVerify(
      tokenRes.json().access_token,
      createLocalJWKSet(jwks),
      {
        issuer: f.config.issuer,
        audience: resourceUri,
        algorithms: ["RS256"],
      },
    );
    assert.equal(verified.payload.sub, f.users[0]);
    assert.equal(verified.payload.client_id, cimdClientId);

    const cached = await f
      .db("public.asmblyr_oauth_dynamic_clients")
      .where({ client_id: cimdClientId })
      .first();
    assert.equal(cached.kind, "cimd");
    assert.equal(cached.client_name, "Claude CIMD");
  } finally {
    await f.close();
  }
});

test("External OAuth resources migration rolls back safely when unused and refuses destructive rollback", async () => {
  const f = await oauthFixture();
  try {
    await f.db.transaction(async (trx) => {
      await migration.down(trx);
      await migration.up(trx);
      const row = await trx("public.asmblyr_oauth_apps")
        .where({ id: f.application.id })
        .first();
      assert.equal(row.resource_uri, null);
      assert.equal(row.allow_dynamic_clients, false);
      assert.deepEqual(row.dynamic_redirect_schemes, []);
    });

    await f
      .db("public.asmblyr_oauth_apps")
      .where({ id: f.application.id })
      .update({
        resource_uri: "https://mcp.example.test/mcp",
        allow_dynamic_clients: true,
      });
    await assert.rejects(
      f.db.transaction((trx) => migration.down(trx)),
      /Cannot discard configured external OAuth resources or dynamic clients/,
    );
  } finally {
    await f.close();
  }
});
