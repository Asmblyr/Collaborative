import assert from "node:assert/strict";
import test from "node:test";
import type { FastifyRequest } from "fastify";
import { createApp } from "../src/app.js";
import { SsoService } from "../src/auth/sso/service.js";
import { SsoProtocol } from "../src/auth/sso/protocol.js";
import {
  browserConfig,
  browserOriginRejectionReason,
  requireBrowserOrigin,
} from "../src/auth/browser/cookies.js";
import { fakeSsoProvider } from "./support/sso-provider.js";

test("browserOriginRejectionReason distinguishes missing, null, mismatched and cross-site origins", () => {
  const config = browserConfig("https://hub.example.test");

  assert.equal(
    browserOriginRejectionReason({ headers: {} }, config),
    "origin_missing",
  );
  assert.equal(
    browserOriginRejectionReason({ headers: { origin: "" } }, config),
    "origin_missing",
  );
  assert.equal(
    browserOriginRejectionReason({ headers: { origin: "null" } }, config),
    "origin_null",
  );
  assert.equal(
    browserOriginRejectionReason(
      { headers: { origin: "https://app.example.test" } },
      config,
    ),
    "origin_mismatch",
  );
  assert.equal(
    browserOriginRejectionReason(
      {
        headers: {
          origin: "https://hub.example.test",
          "sec-fetch-site": "cross-site",
        },
      },
      config,
    ),
    "cross_site",
  );
  assert.equal(
    browserOriginRejectionReason(
      {
        headers: {
          origin: "https://hub.example.test",
          "sec-fetch-site": "same-origin",
        },
      },
      config,
    ),
    null,
  );
});

test("requireBrowserOrigin logs safe rejection metadata without query strings or raw headers", () => {
  const config = browserConfig("https://hub.example.test");
  const warnings: Array<{ payload: Record<string, unknown>; message: string }> =
    [];
  const request = {
    method: "POST",
    url: "/sign/sso/okkam?secret=should-not-log",
    headers: {
      origin: "null",
      cookie: "asmblyr_session=super-secret",
      "sec-fetch-site": "same-origin",
      "sec-fetch-mode": "untrusted-header-value",
    },
    log: {
      warn(payload: Record<string, unknown>, message: string) {
        warnings.push({ payload, message });
      },
    },
  } as unknown as FastifyRequest;

  assert.throws(
    () => requireBrowserOrigin(request, config),
    (error: unknown) =>
      error instanceof Error &&
      error.message === "Forbidden origin" &&
      (error as { statusCode?: number }).statusCode === 403,
  );

  assert.equal(warnings.length, 1);
  assert.deepEqual(warnings[0].payload, {
    event: "auth.browser.origin_rejected",
    reason: "origin_null",
    method: "POST",
    path: "/sign/sso/okkam",
    secFetchSite: "same-origin",
    secFetchMode: "other",
  });
  const serialized = JSON.stringify(warnings[0]);
  assert.equal(serialized.includes("should-not-log"), false);
  assert.equal(serialized.includes("super-secret"), false);
  assert.equal(serialized.includes("untrusted-header-value"), false);
});

test("POST /api/auth/browser/sso/:provider/start enforces origin, provider and payload validation", async (t) => {
  const fake = await fakeSsoProvider();
  const app = createApp({
    logger: false,
    sso: new SsoService([fake.provider], new SsoProtocol(fake.transport)),
  });
  t.after(() => app.close());

  const origin = "http://localhost:3000";
  for (const headers of [
    {},
    { origin: "null" },
    { origin: "https://evil.example" },
    { origin, "sec-fetch-site": "cross-site" },
  ]) {
    const rejected = await app.inject({
      method: "POST",
      url: "/api/auth/browser/sso/okkam/start",
      headers,
      payload: { intent: "login" },
    });
    assert.equal(rejected.statusCode, 403);
  }

  const missingProvider = await app.inject({
    method: "POST",
    url: "/api/auth/browser/sso/unknown/start",
    headers: { origin },
    payload: { intent: "login" },
  });
  assert.equal(missingProvider.statusCode, 404);

  for (const payload of [
    { intent: "invalid" },
    { intent: "login", extra: true },
    { intent: "login", next: 123 },
  ]) {
    const invalid = await app.inject({
      method: "POST",
      url: "/api/auth/browser/sso/okkam/start",
      headers: { origin },
      payload,
    });
    assert.equal(invalid.statusCode, 400);
  }
});
