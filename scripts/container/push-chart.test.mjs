import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import test from "node:test";
import {
  extractTagNotFoundDigest,
  tagManifestWithRetry,
} from "./push-chart.mjs";

test("extractTagNotFoundDigest parses oras-go Tag 404 error output", () => {
  const digest = `sha256:${"a".repeat(64)}`;
  const helmError = `Error: failed to perform "Tag" on destination: ${digest}: not found\n`;

  assert.equal(extractTagNotFoundDigest(helmError), digest);
  assert.equal(
    extractTagNotFoundDigest("Error: unauthorized: authentication required"),
    null,
  );
});

test("tagManifestWithRetry waits for 404 indexing lag and tags verified manifest", async (t) => {
  const manifestBody = Buffer.from(
    JSON.stringify({
      schemaVersion: 2,
      annotations: { "org.opencontainers.image.version": "0.1.0" },
    }),
    "utf8",
  );
  const digest = `sha256:${createHash("sha256").update(manifestBody).digest("hex")}`;
  const expectedBasic = `Basic ${Buffer.from("octocat:secret-token", "utf8").toString("base64")}`;
  let getAttempts = 0;
  let taggedPayload = null;
  let taggedContentType = null;

  const server = createServer(async (req, res) => {
    const requestUrl = new URL(req.url ?? "/", "http://127.0.0.1");

    if (req.method === "GET" && requestUrl.pathname === "/token") {
      assert.equal(req.headers.authorization, expectedBasic);
      assert.equal(requestUrl.searchParams.get("service"), "ghcr.io");
      assert.equal(
        requestUrl.searchParams.get("scope"),
        "repository:asmblyr/charts/collaborative:pull,push",
      );
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ token: "registry-bearer-token" }));
      return;
    }

    if (
      req.method === "GET" &&
      requestUrl.pathname ===
        `/v2/asmblyr/charts/collaborative/manifests/${digest}`
    ) {
      assert.equal(req.headers.authorization, "Bearer registry-bearer-token");
      getAttempts += 1;
      if (getAttempts < 3) {
        res.writeHead(404, { "content-type": "application/json" });
        res.end(JSON.stringify({ errors: [{ code: "MANIFEST_UNKNOWN" }] }));
        return;
      }

      res.writeHead(200, {
        "content-type": "application/vnd.oci.image.manifest.v1+json",
        "docker-content-digest": digest,
      });
      res.end(manifestBody);
      return;
    }

    if (
      req.method === "PUT" &&
      requestUrl.pathname === "/v2/asmblyr/charts/collaborative/manifests/0.1.0"
    ) {
      assert.equal(req.headers.authorization, "Bearer registry-bearer-token");
      taggedContentType = req.headers["content-type"];
      const chunks = [];
      for await (const chunk of req) {
        chunks.push(chunk);
      }
      taggedPayload = Buffer.concat(chunks);
      res.writeHead(201, { "docker-content-digest": digest });
      res.end();
      return;
    }

    res.writeHead(500);
    res.end();
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const address = server.address();
  assert.ok(address && typeof address === "object");
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const result = await tagManifestWithRetry({
    registryHost: "ghcr.io",
    registryBaseUrl: baseUrl,
    tokenUrl: `${baseUrl}/token`,
    service: "ghcr.io",
    repository: "asmblyr/charts/collaborative",
    digest,
    tag: "0.1.0",
    username: "octocat",
    password: "secret-token",
    retryDelaysMs: [0, 0, 0],
    sleepImpl: async () => {},
  });

  assert.equal(getAttempts, 3);
  assert.equal(taggedContentType, "application/vnd.oci.image.manifest.v1+json");
  assert.deepEqual(taggedPayload, manifestBody);
  assert.deepEqual(result, {
    repository: "asmblyr/charts/collaborative",
    tag: "0.1.0",
    digest,
  });
});

test("tagManifestWithRetry rejects tampered manifest bytes", async (t) => {
  const expectedDigest = `sha256:${"b".repeat(64)}`;
  const server = createServer((req, res) => {
    const requestUrl = new URL(req.url ?? "/", "http://127.0.0.1");
    if (requestUrl.pathname === "/token") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ token: "registry-bearer-token" }));
      return;
    }

    res.writeHead(200, {
      "content-type": "application/vnd.oci.image.manifest.v1+json",
    });
    res.end(Buffer.from("{}", "utf8"));
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const address = server.address();
  assert.ok(address && typeof address === "object");
  const baseUrl = `http://127.0.0.1:${address.port}`;

  await assert.rejects(
    () =>
      tagManifestWithRetry({
        registryHost: "ghcr.io",
        registryBaseUrl: baseUrl,
        tokenUrl: `${baseUrl}/token`,
        service: "ghcr.io",
        repository: "asmblyr/charts/collaborative",
        digest: expectedDigest,
        tag: "0.1.0",
        username: "octocat",
        password: "secret-token",
        retryDelaysMs: [0],
        sleepImpl: async () => {},
      }),
    /digest mismatch/i,
  );
});
