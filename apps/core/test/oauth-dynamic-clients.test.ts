import test from "node:test";
import assert from "node:assert/strict";
import { parseApplication } from "../src/oauth/input.js";
import {
  BLOCKED_DYNAMIC_REDIRECT_SCHEMES,
  DynamicClientError,
  isRedirectUriAllowedForResource,
  normalizeResourceUri,
  parseDynamicRedirectSchemes,
  parseResourceUri,
  validateDynamicRedirectUri,
} from "../src/oauth/resource-uri.js";
import {
  isBlockedCimdIp,
  parseCimdCacheTtl,
  parseCimdMetadata,
  validateCimdClientId,
} from "../src/oauth/cimd.js";
import { fetchCimdDocument } from "../src/oauth/cimd-fetch.js";
import { parseDcrRequest } from "../src/oauth/dynamic-clients.js";

test("resource URI normalization canonicalizes origins, preserves paths, and rejects unsafe URLs", () => {
  assert.equal(
    normalizeResourceUri("https://MCP.Example.COM/"),
    "https://mcp.example.com",
  );
  assert.equal(
    normalizeResourceUri("https://MCP.Example.COM"),
    "https://mcp.example.com",
  );
  assert.equal(
    normalizeResourceUri("https://mcp.example.com/v1/mcp"),
    "https://mcp.example.com/v1/mcp",
  );
  assert.equal(
    normalizeResourceUri("http://127.0.0.1:8080/mcp"),
    "http://127.0.0.1:8080/mcp",
  );
  assert.equal(
    normalizeResourceUri("http://localhost:8080/"),
    "http://localhost:8080",
  );
  assert.equal(parseResourceUri(""), "");
  assert.equal(parseResourceUri("   "), "");

  for (const invalid of [
    "http://mcp.example.com/mcp",
    "https://user:pass@mcp.example.com/mcp",
    "https://@mcp.example.com/mcp",
    "https://mcp.example.com/mcp#frag",
    "https://mcp.example.com/mcp#",
    "https://mcp.example.com/mcp?foo=bar",
    "https://mcp.example.com/mcp?",
    "https://mcp.example.com/mcp\\evil",
    "https://mcp.example.com/*",
    "javascript:alert(1)",
    "not-a-url",
  ]) {
    assert.equal(normalizeResourceUri(invalid), null, invalid);
    assert.throws(() => parseResourceUri(invalid), invalid);
  }
});

test("parseApplication enforces external MCP protected resource invariants and dynamic scheme blocklist", () => {
  const base = {
    name: "External MCP",
    description: "",
    enabled: true,
    clientType: "public",
    redirectUris: [],
    userIds: [],
    audience: "",
    scopes: [],
  };

  // Pure external MCP resource with dynamic clients: empty redirectUris allowed, audience defaults to resourceUri.
  const external = parseApplication({
    ...base,
    resourceUri: "https://MCP.Example.com/mcp",
    allowDynamicClients: true,
    dynamicRedirectSchemes: ["Cursor", "vscode", "cursor"],
  });
  assert.equal(external.resourceUri, "https://mcp.example.com/mcp");
  assert.equal(external.audience, "https://mcp.example.com/mcp");
  assert.equal(external.allowDynamicClients, true);
  assert.deepEqual(external.dynamicRedirectSchemes, ["cursor", "vscode"]);
  assert.deepEqual(external.redirectUris, []);
  assert.equal(external.clientType, "public");

  // Confidential apps explicitly require at least one redirect URI even with allowDynamicClients.
  assert.throws(() =>
    parseApplication({
      ...base,
      clientType: "confidential",
      resourceUri: "https://mcp.example.com/mcp",
      allowDynamicClients: true,
    }),
  );

  // Dynamic clients require resourceUri.
  assert.throws(() =>
    parseApplication({
      ...base,
      allowDynamicClients: true,
      resourceUri: "",
    }),
  );

  // Dynamic redirect schemes require allowDynamicClients=true.
  assert.throws(() =>
    parseApplication({
      ...base,
      redirectUris: ["http://localhost:4567/cb"],
      allowDynamicClients: false,
      dynamicRedirectSchemes: ["cursor"],
    }),
  );

  // Without allowDynamicClients, redirectUris remains required.
  assert.throws(() => parseApplication(base));

  // Bidi/control chars rejected in app names.
  assert.throws(() =>
    parseApplication({
      ...base,
      name: "Evil\u202eMCP",
      resourceUri: "https://mcp.example.com/mcp",
      allowDynamicClients: true,
    }),
  );

  // Blocked schemes and oversized lists are rejected.
  for (const blocked of BLOCKED_DYNAMIC_REDIRECT_SCHEMES) {
    assert.throws(() => parseDynamicRedirectSchemes([blocked]), blocked);
  }
  assert.throws(() => parseDynamicRedirectSchemes(["1bad"]));
  assert.throws(() =>
    parseDynamicRedirectSchemes(
      Array.from({ length: 11 }, (_, index) => `ide${index}`),
    ),
  );
});

test("dynamic redirect URI validator permits loopback HTTP and allowlisted IDE schemes, rejecting HTTPS and dangerous schemes", () => {
  assert.deepEqual(validateDynamicRedirectUri("http://127.0.0.1:4321/cb"), {
    uri: "http://127.0.0.1:4321/cb",
    kind: "loopback",
    scheme: "http",
  });
  assert.deepEqual(validateDynamicRedirectUri("http://localhost:8080/oauth"), {
    uri: "http://localhost:8080/oauth",
    kind: "loopback",
    scheme: "http",
  });
  assert.deepEqual(validateDynamicRedirectUri("http://[::1]:5000/cb"), {
    uri: "http://[::1]:5000/cb",
    kind: "loopback",
    scheme: "http",
  });
  assert.deepEqual(
    validateDynamicRedirectUri(
      "cursor://anysphere.cursor-retrieval/oauth/callback",
    ),
    {
      uri: "cursor://anysphere.cursor-retrieval/oauth/callback",
      kind: "custom",
      scheme: "cursor",
    },
  );

  assert.equal(
    isRedirectUriAllowedForResource("http://127.0.0.1:4321/cb", []),
    true,
  );
  assert.equal(
    isRedirectUriAllowedForResource(
      "cursor://anysphere.cursor-retrieval/oauth/callback",
      [],
    ),
    false,
  );
  assert.equal(
    isRedirectUriAllowedForResource(
      "cursor://anysphere.cursor-retrieval/oauth/callback",
      ["cursor"],
    ),
    true,
  );
  assert.equal(
    isRedirectUriAllowedForResource("vscode://publisher.ext/cb", ["cursor"]),
    false,
  );

  for (const bad of [
    "https://evil.example/cb",
    "https://127.0.0.1:4321/cb",
    "http://evil.example/cb",
    "http://127.0.0.1:0/cb",
    "http://127.0.0.1:4321",
    "http://127.0.0.1:4321/cb#frag",
    "http://127.0.0.1:4321/*",
    "http://user:pass@127.0.0.1:4321/cb",
    "http://@127.0.0.1:4321/cb",
    "http://127.0.0.1:4321\\@evil.test/cb",
    "http://127.0.0.1:4321/../cb",
    "http://127.0.0.1:4321/cb with space",
    "javascript://alert(1)",
    "file:///etc/passwd",
    "data://text/html,hi",
    "cursor://",
    "cursor:///no-host",
    "cursor://@host/cb",
    "cursor://host\\evil/cb",
    "cursor://host/../cb",
    "cursor://../cb",
  ]) {
    assert.throws(
      () => validateDynamicRedirectUri(bad),
      (err: unknown) =>
        err instanceof DynamicClientError &&
        err.error === "invalid_redirect_uri",
      bad,
    );
  }
});

test("DCR request parser enforces public PKCE-only metadata and rejects Bidi/control spoofing", () => {
  const parsed = parseDcrRequest({
    redirect_uris: ["http://127.0.0.1:4321/cb"],
  });
  assert.equal(parsed.clientName, "MCP client");
  assert.deepEqual(parsed.redirectUris, ["http://127.0.0.1:4321/cb"]);
  assert.deepEqual(parsed.grantTypes, ["authorization_code", "refresh_token"]);
  assert.deepEqual(parsed.responseTypes, ["code"]);

  const authCodeOnly = parseDcrRequest({
    client_name: "Short Client",
    redirect_uris: ["http://127.0.0.1:4321/cb"],
    grant_types: ["authorization_code"],
  });
  assert.deepEqual(authCodeOnly.grantTypes, ["authorization_code"]);

  for (const badName of [
    "Evil\u202eClient",
    "Bad\u0085Name",
    "Bad\u2066Name",
  ]) {
    assert.throws(
      () =>
        parseDcrRequest({
          client_name: badName,
          redirect_uris: ["http://127.0.0.1:4321/cb"],
        }),
      (err: unknown) =>
        err instanceof DynamicClientError &&
        err.error === "invalid_client_metadata",
      badName,
    );
  }

  assert.throws(
    () =>
      parseDcrRequest({
        client_name: "Confidential",
        redirect_uris: ["http://127.0.0.1:4321/cb"],
        token_endpoint_auth_method: "client_secret_basic",
      }),
    (err: unknown) =>
      err instanceof DynamicClientError &&
      err.error === "invalid_client_metadata",
  );
  assert.throws(() =>
    parseDcrRequest({
      redirect_uris: ["http://127.0.0.1:4321/cb"],
      grant_types: ["client_credentials"],
    }),
  );
  assert.throws(() =>
    parseDcrRequest({
      redirect_uris: ["http://127.0.0.1:4321/cb"],
      response_types: ["token"],
    }),
  );
  assert.throws(() =>
    parseDcrRequest({
      redirect_uris: ["https://attacker.example/cb"],
    }),
  );
});

test("SSRF IP blocker rejects private, loopback, link-local, CGNAT, ULA, IPv4-compatible/mapped/translated, Teredo, 6to4, and relay ranges", () => {
  for (const blocked of [
    "0.0.0.0",
    "10.0.0.1",
    "127.0.0.1",
    "127.1.2.3",
    "100.64.0.1",
    "100.127.255.254",
    "169.254.169.254",
    "172.16.0.1",
    "172.31.255.254",
    "192.168.1.1",
    "192.0.2.1",
    "192.88.99.1",
    "198.18.0.1",
    "224.0.0.1",
    "255.255.255.255",
    "::",
    "::1",
    "::127.0.0.1",
    "::169.254.169.254",
    "::10.0.0.1",
    "::ffff:127.0.0.1",
    "::ffff:169.254.169.254",
    "::ffff:10.0.0.1",
    "::ffff:100.64.0.1",
    "::ffff:0:127.0.0.1",
    "::ffff:0:169.254.169.254",
    "64:ff9b::169.254.169.254",
    "fc00::1",
    "fd12:3456::1",
    "fe80::1",
    "ff02::1",
    "2001::1",
    "2001::a9fe:a9fe",
    "2001:00::1",
    "2001:0000::1",
    "2001:2::1",
    "2001:10::1",
    "2001:20::1",
    "2001:db8::1",
    "2002:7f00:0001::1",
    "not-an-ip",
  ]) {
    assert.equal(
      isBlockedCimdIp(blocked),
      true,
      `expected blocked: ${blocked}`,
    );
  }

  for (const allowed of [
    "1.1.1.1",
    "8.8.8.8",
    "93.184.216.34",
    "2606:2800:220:1:248:1893:25c8:1946",
  ]) {
    assert.equal(
      isBlockedCimdIp(allowed),
      false,
      `expected allowed: ${allowed}`,
    );
  }
});

test("CIMD URL validation, metadata parsing, TTL clamping, and SSRF-safe fetch pipeline", async () => {
  assert.ok(
    validateCimdClientId("https://client.example.com/oauth/client.json"),
  );
  for (const badUrl of [
    "http://client.example.com/oauth/client.json",
    "https://client.example.com:8443/oauth/client.json",
    "https://client.example.com/",
    "https://client.example.com",
    "https://client.example.com/oauth/client.json?nonce=1",
    "https://client.example.com/oauth/client.json?",
    "https://127.0.0.1/client.json",
    "https://93.184.216.34/client.json",
    "https://localhost/client.json",
    "https://localhost./client.json",
    "https://client.example.com./client.json",
    "https://postgres/client.json",
    "https://meta.internal/client.json",
    "https://printer.local/client.json",
    "https://router.home.arpa/client.json",
    "https://svc.default.svc.cluster.local/client.json",
    "https://client.example.com/oauth/../client.json",
    "https://user:pass@client.example.com/client.json",
    "https://@client.example.com/client.json",
    "https://client.example.com/client.json#frag",
    "https://client.example.com/client.json#",
  ]) {
    assert.equal(validateCimdClientId(badUrl), null, badUrl);
  }

  assert.equal(parseCimdCacheTtl(undefined), 300);
  assert.equal(parseCimdCacheTtl("public, max-age=5"), 60);
  assert.equal(parseCimdCacheTtl("max-age=600"), 600);
  assert.equal(parseCimdCacheTtl("max-age=86400"), 900);

  const clientId = "https://client.example.com/oauth/client.json";
  const validDoc = {
    client_id: clientId,
    client_name: "Example CIMD",
    redirect_uris: ["http://127.0.0.1:4321/cb"],
    token_endpoint_auth_method: "none",
    grant_types: ["authorization_code"],
    response_types: ["code"],
  };
  assert.deepEqual(parseCimdMetadata(clientId, validDoc), {
    clientId,
    clientName: "Example CIMD",
    redirectUris: ["http://127.0.0.1:4321/cb"],
    grantTypes: ["authorization_code"],
  });
  assert.throws(() =>
    parseCimdMetadata(clientId, {
      ...validDoc,
      client_name: "Spoof\u202eClient",
    }),
  );
  assert.throws(() =>
    parseCimdMetadata(clientId, {
      ...validDoc,
      client_id: "https://other.example/x",
    }),
  );
  assert.throws(() =>
    parseCimdMetadata(clientId, {
      ...validDoc,
      token_endpoint_auth_method: "client_secret_basic",
    }),
  );
  assert.throws(() =>
    parseCimdMetadata(clientId, {
      ...validDoc,
      redirect_uris: ["https://evil.example/cb"],
    }),
  );

  // Pins resolved public IP on HTTP request and honors Cache-Control max-age.
  let pinnedAddress = "";
  const fetched = await fetchCimdDocument(clientId, {
    dnsLookup: async () => [{ address: "93.184.216.34", family: 4 }],
    httpRequest: async (params) => {
      pinnedAddress = params.address;
      return {
        status: 200,
        contentType: "application/json; charset=utf-8",
        cacheControl: "public, max-age=600",
        body: JSON.stringify(validDoc),
      };
    },
  });
  assert.equal(pinnedAddress, "93.184.216.34");
  assert.equal(fetched.ttlSeconds, 600);
  assert.equal(fetched.clientName, "Example CIMD");
  assert.deepEqual(fetched.grantTypes, ["authorization_code"]);

  // Rejects mixed DNS result containing a blocked IP (metadata endpoint).
  let calledHttp = false;
  await assert.rejects(
    fetchCimdDocument(clientId, {
      dnsLookup: async () => [
        { address: "93.184.216.34", family: 4 },
        { address: "169.254.169.254", family: 4 },
      ],
      httpRequest: async () => {
        calledHttp = true;
        return { status: 200, contentType: "application/json", body: "{}" };
      },
    }),
    /blocked IP/,
  );
  assert.equal(calledHttp, false);

  // Rejects HTTP redirects (zero redirects).
  await assert.rejects(
    fetchCimdDocument(clientId, {
      dnsLookup: async () => [{ address: "93.184.216.34", family: 4 }],
      httpRequest: async () => ({
        status: 302,
        contentType: "application/json",
        body: "",
      }),
    }),
    /redirects/,
  );

  // Rejects oversized streaming body (> 16 KiB).
  await assert.rejects(
    fetchCimdDocument(clientId, {
      dnsLookup: async () => [{ address: "93.184.216.34", family: 4 }],
      httpRequest: async () => ({
        status: 200,
        contentType: "application/json",
        body: (async function* () {
          yield Buffer.alloc(10_000, "a");
          yield Buffer.alloc(10_000, "b");
        })(),
      }),
    }),
    /size limit/,
  );

  // Rejects non-JSON content-type.
  await assert.rejects(
    fetchCimdDocument(clientId, {
      dnsLookup: async () => [{ address: "93.184.216.34", family: 4 }],
      httpRequest: async () => ({
        status: 200,
        contentType: "text/html",
        body: JSON.stringify(validDoc),
      }),
    }),
    /JSON/,
  );
});
