import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { oauthCookies } from "../src/lib/oauth-cookies";

test("OAuth proxy forwards only exact protocol cookie names, never main sessions or unrelated credentials", () => {
  const value =
    "asmblyr_access=secret; asmblyr_refresh=refresh-secret; asmblyr_oidc_interaction=flow; asmblyr_oidc_interaction.sig=signature; asmblyr_oidc_session_extra=wrong; other_password=hidden";
  assert.equal(
    oauthCookies(value),
    "asmblyr_oidc_interaction=flow; asmblyr_oidc_interaction.sig=signature",
  );
  assert.equal(oauthCookies(""), "");
  assert.equal(
    oauthCookies("asmblyr_oidc_session=s; asmblyr_oidc_resume=r"),
    "asmblyr_oidc_session=s; asmblyr_oidc_resume=r",
  );
});

test("OAuth UI routes keep cross-origin referrers empty without forcing Origin: null on same-origin login", () => {
  const nextConfig = readFileSync(path.resolve("next.config.ts"), "utf8");
  const interactionPage = readFileSync(
    path.resolve("src/app/oauth/interaction/[uid]/page.tsx"),
    "utf8",
  );
  const consentComponent = readFileSync(
    path.resolve("src/components/oauth/consent.tsx"),
    "utf8",
  );

  assert.match(
    nextConfig,
    /source:\s*"\/oauth\/:path\*"[\s\S]*?key:\s*"Referrer-Policy",\s*value:\s*"same-origin"/,
  );
  assert.match(
    nextConfig,
    /source:\s*"\/login"[\s\S]*?key:\s*"Referrer-Policy",\s*value:\s*"strict-origin-when-cross-origin"/,
  );
  assert.match(interactionPage, /referrer:\s*"same-origin"/);
  assert.doesNotMatch(interactionPage, /referrer:\s*"no-referrer"/);
  assert.doesNotMatch(consentComponent, /<Link[\s\S]*?\/login\?reauth=1/);
  assert.match(consentComponent, /<a[\s\S]*?\/login\?reauth=1/);
});
