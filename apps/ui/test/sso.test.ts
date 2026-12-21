import assert from "node:assert/strict";
import test from "node:test";
import {
  copyTranslationKey,
  coreTranslations,
} from "@asmblyr-collaborative/contracts/translations";
import { HttpError } from "../src/lib/http-request";
import {
  parseSsoAuthorizationUrl,
  ssoMessage,
  ssoProviderKey,
  ssoStartErrorMessage,
  startBrowserSso,
} from "../src/lib/sso";

test("callback errors display only known messages, never provider text or object properties", () => {
  const fallback = ssoMessage("unknown");
  for (const code of [
    "__proto__",
    "constructor",
    "toString",
    "<script>token</script>",
  ]) {
    assert.equal(ssoMessage(code), fallback);
  }
  assert.equal(ssoMessage(null), null);
  assert.match(ssoMessage("SSO_NOT_LINKED")!, /подключите провайдера/);
  assert.equal(ssoProviderKey("okkam"), true);
  assert.equal(ssoProviderKey("../okkam"), false);
});

test("startBrowserSso uses CORS-mode fetch and validates returned authorization URL", async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const fetcher: typeof fetch = async (input, init) => {
    calls.push({ url: String(input), init });
    return new Response(
      JSON.stringify({
        data: { url: "https://idp.example.test/authorize?state=abc" },
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  };

  const loginUrl = await startBrowserSso(
    "okkam",
    { intent: "login", next: "/oauth/interaction/uid-1" },
    fetcher,
  );
  assert.equal(loginUrl, "https://idp.example.test/authorize?state=abc");
  assert.equal(calls[0].url, "/api/auth/browser/sso/okkam/start");
  assert.equal(calls[0].init?.method, "POST");
  assert.equal(calls[0].init?.mode, "cors");
  assert.equal(calls[0].init?.credentials, "same-origin");
  assert.deepEqual(JSON.parse(String(calls[0].init?.body)), {
    intent: "login",
    next: "/oauth/interaction/uid-1",
  });

  await startBrowserSso("okkam", { intent: "link", next: "/ignored" }, fetcher);
  assert.deepEqual(JSON.parse(String(calls[1].init?.body)), { intent: "link" });

  for (const unsafe of [
    "",
    "javascript:alert(1)",
    "data:text/html,hi",
    "/relative/path",
  ]) {
    assert.throws(() => parseSsoAuthorizationUrl(unsafe));
  }
});

test("ssoStartErrorMessage maps failures to translated catalog strings", () => {
  const samples = [
    ssoStartErrorMessage(new HttpError("Unauthorized", 401)),
    ssoStartErrorMessage(new HttpError("Not found", 404)),
    ssoStartErrorMessage(
      new HttpError("Unavailable", 503, "SSO_PROVIDER_UNAVAILABLE"),
    ),
    ssoStartErrorMessage(new HttpError("Forbidden", 403, "INVALID_REQUEST")),
    ssoStartErrorMessage(new TypeError("Failed to fetch")),
    ssoStartErrorMessage(new Error("Unexpected")),
  ];

  for (const message of samples) {
    const key = copyTranslationKey(message);
    assert.equal(coreTranslations.ru[key], message, message);
    assert.ok(coreTranslations.en[key], message);
  }
});
