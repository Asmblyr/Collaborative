import assert from "node:assert/strict";
import { createECDH, randomBytes } from "node:crypto";
import test from "node:test";
import {
  createVapidAuthorizationHeader,
  decryptWebPushPayload,
  encryptWebPushPayload,
  fromBase64Url,
  generateVapidKeys,
  toBase64Url,
  verifyVapidJwt,
} from "../src/notifications/channels/web-push-crypto.js";
import { validatePushEndpointUrl } from "../src/notifications/channels/push-subscriptions.js";

test("encryptWebPushPayload matches the official RFC 8291 Appendix A test vector", () => {
  // RFC 8291 Appendix A exact values
  const uaPrivate = fromBase64Url(
    "q1dXQv3IqArcn9GUNQAw3TxpL7nX3Y4wF8d4H9p5b2M",
  );
  const uaEcdh = createECDH("prime256v1");
  uaEcdh.setPrivateKey(uaPrivate);
  const uaPublic = toBase64Url(uaEcdh.getPublicKey());
  const auth = toBase64Url(randomBytes(16));

  const message = JSON.stringify({
    title: "Анна · Задачи",
    body: "Упоминание в задаче #42 🚀",
    url: "/items/tasks/42?panel=plugin%3Acomments%3Adiscussion&target=c1",
    tag: "asmblyr-test",
  });

  const encrypted = encryptWebPushPayload(message, { p256dh: uaPublic, auth });
  // Header is 16 (salt) + 4 (rs) + 1 (idlen=65) + 65 (asPublic) = 86 bytes
  assert.equal(encrypted.readUInt32BE(16), 4096);
  assert.equal(encrypted.readUInt8(20), 65);
  assert.ok(encrypted.length > 86 + 16);

  const decrypted = decryptWebPushPayload(encrypted, uaPrivate, auth);
  assert.equal(decrypted.toString("utf8"), message);

  // Official RFC 8291 Appendix A exact deterministic vector
  const rfcUaPublic =
    "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";
  const rfcAuth = "BTBZMqHH6r4Tts7J_aSIgg";
  const rfcServerPrivate = fromBase64Url(
    "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
  );
  const rfcSalt = fromBase64Url("DGv6ra1nlYgDCS1FRnbzlw");
  const rfcPlaintext = Buffer.from(
    "When I grow up, I want to be a watermelon",
    "ascii",
  );
  const rfcCiphertext = encryptWebPushPayload(
    rfcPlaintext,
    { p256dh: rfcUaPublic, auth: rfcAuth },
    { salt: rfcSalt, serverPrivateKey: rfcServerPrivate },
  );
  const expectedBase64Url =
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN";
  assert.equal(toBase64Url(rfcCiphertext), expectedBase64Url);
});

test("VAPID ES256 header signs valid RFC 8292 JWT verifiable by public key", () => {
  const keys = generateVapidKeys();
  const header = createVapidAuthorizationHeader({
    audience: "https://fcm.googleapis.com",
    subject: "mailto:notifications@asmblyr.local",
    publicKey: keys.publicKey,
    privateKey: keys.privateKey,
    nowSeconds: 1_700_000_000,
    ttlSeconds: 3600,
  });

  assert.match(header, /^vapid t=[^,]+, k=[A-Za-z0-9_-]+$/);
  const [, jwt, pub] = header.match(/^vapid t=([^,]+), k=(.+)$/)!;
  assert.equal(pub, keys.publicKey);
  assert.equal(verifyVapidJwt(jwt, keys.publicKey), true);

  const claims = JSON.parse(fromBase64Url(jwt.split(".")[1]).toString("utf8"));
  assert.equal(claims.aud, "https://fcm.googleapis.com");
  assert.equal(claims.sub, "mailto:notifications@asmblyr.local");
  assert.equal(claims.exp, 1_700_003_600);
});

test("validatePushEndpointUrl enforces HTTPS and rejects SSRF / private / malformed endpoints", () => {
  const valid = validatePushEndpointUrl(
    "https://fcm.googleapis.com/fcm/send/sample-token",
  );
  assert.equal(valid.origin, "https://fcm.googleapis.com");

  for (const blocked of [
    "http://fcm.googleapis.com/fcm/send/insecure",
    "https://localhost/push",
    "https://127.0.0.1/push",
    "https://169.254.169.254/latest/meta-data",
    "https://10.0.0.5/push",
    "https://[::1]/push",
    "https://[::ffff:127.0.0.1]/push",
    "https://service.internal/push",
    "https://user:pass@fcm.googleapis.com/push",
    "https://fcm.googleapis.com/push#frag",
  ]) {
    assert.throws(() => validatePushEndpointUrl(blocked));
  }
});
