import "./support/require-test-database.js";
import assert from "node:assert/strict";
import { createECDH, randomBytes } from "node:crypto";
import test from "node:test";
import { loadPlugins } from "../src/plugins/load.js";
import { WebPushChannelAdapter } from "../src/notifications/channels/web-push-adapter.js";
import { NotificationDeliveryWorker } from "../src/notifications/channels/worker.js";
import {
  decryptWebPushPayload,
  toBase64Url,
  verifyVapidJwt,
} from "../src/notifications/channels/web-push-crypto.js";
import type { PushHttpRequest } from "../src/notifications/channels/types.js";
import { pluginItemsFixture } from "./support/plugin-items-fixture.js";

function createTestSubscriber() {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  return {
    privateKey: ecdh.getPrivateKey(),
    p256dh: toBase64Url(ecdh.getPublicKey()),
    auth: toBase64Url(randomBytes(16)),
  };
}

test("notification preferences, VAPID config, push subscriptions, outbox delivery, privacy mode, ACL recheck, and 410 cleanup", async (t) => {
  const plugins = await loadPlugins(
    new URL("../../../package.json", import.meta.url),
    { sourcePlugins: true },
  );
  const comments = plugins.find((plugin) => plugin.namespace === "comments")!;
  const delivered: PushHttpRequest[] = [];
  let nextStatus = 201;

  const f = await pluginItemsFixture({
    plugins: [comments],
    pushTransport: async (request) => {
      delivered.push(request);
      return { status: nextStatus };
    },
    notificationWorkerIntervalMs: 0,
  });
  t.after(f.close);

  // 1. Default preferences & update validation.
  const defaults = await f.call(
    "GET",
    "/notifications/preferences",
    undefined,
    200,
    f.memberToken,
  );
  assert.equal(defaults.webPushEnabled, true);
  assert.equal(defaults.browserAlertsEnabled, true);
  assert.equal(defaults.hidePreview, false);
  assert.equal(defaults.categories.mention, true);

  await f.call(
    "PUT",
    "/notifications/preferences",
    { unknownKey: true },
    400,
    f.memberToken,
  );

  // 2. VAPID config is human-only and returns public key only.
  const config = await f.call(
    "GET",
    "/notifications/push/config",
    undefined,
    200,
    f.memberToken,
  );
  assert.equal(config.supported, true);
  assert.ok(config.vapidPublicKey.length > 60);
  assert.equal("privateKey" in config, false);

  // 3. Reject SSRF / invalid push subscriptions.
  const subscriber = createTestSubscriber();
  await f.call(
    "POST",
    "/notifications/push/subscriptions",
    {
      endpoint: "https://127.0.0.1/push",
      keys: { p256dh: subscriber.p256dh, auth: subscriber.auth },
    },
    400,
    f.memberToken,
  );

  // 4. Register valid push subscription; secrets are never returned on GET.
  const createdSub = (
    await f.call(
      "POST",
      "/notifications/push/subscriptions",
      {
        endpoint: "https://fcm.googleapis.com/fcm/send/member-device-1",
        keys: { p256dh: subscriber.p256dh, auth: subscriber.auth },
        deviceLabel: "Chrome · Linux",
      },
      201,
      f.memberToken,
    )
  ).data;
  assert.equal(createdSub.deviceLabel, "Chrome · Linux");
  assert.equal(createdSub.endpointOrigin, "https://fcm.googleapis.com");
  assert.equal("p256dh" in createdSub, false);
  assert.equal("auth" in createdSub, false);

  // Foreign user cannot delete another user's subscription.
  await f.call(
    "DELETE",
    `/notifications/push/subscriptions/${createdSub.id}`,
    undefined,
    404,
  );

  // 5. Direct test push encrypts and signs properly.
  const testResult = await f.call(
    "POST",
    "/notifications/push/test",
    { subscriptionId: createdSub.id },
    200,
    f.memberToken,
  );
  assert.deepEqual(testResult, { sent: 1, failed: 0, removed: 0 });
  assert.equal(delivered.length, 1);
  const [, jwt] =
    delivered[0].headers.authorization.match(/^vapid t=([^,]+), k=/)!;
  assert.equal(verifyVapidJwt(jwt, config.vapidPublicKey), true);
  const decryptedTest = JSON.parse(
    decryptWebPushPayload(
      Buffer.from(delivered[0].body),
      subscriber.privateKey,
      subscriber.auth,
    ).toString("utf8"),
  );
  assert.equal(decryptedTest.url, "/notifications");

  // 6. Real notification delivery through transactional outbox + worker.
  delivered.length = 0;
  const adapter = new WebPushChannelAdapter({
    transport: async (request) => {
      delivered.push(request);
      return { status: nextStatus };
    },
  });
  const worker = new NotificationDeliveryWorker(f.db, [adapter]);

  await f.call(
    "POST",
    `/comments/${f.collection}/1`,
    { body: "Срочно посмотри отчёт!", mentionUserIds: [f.member.id] },
    201,
  );
  await worker.drainOnce();
  assert.equal(delivered.length, 1);
  const decryptedComment = JSON.parse(
    decryptWebPushPayload(
      Buffer.from(delivered[0].body),
      subscriber.privateKey,
      subscriber.auth,
    ).toString("utf8"),
  );
  assert.equal(decryptedComment.body, "Срочно посмотри отчёт!");
  assert.equal(decryptedComment.category, "mention");

  // 7. Privacy mode hides excerpt and actor in OS push payload.
  delivered.length = 0;
  await f.call(
    "PUT",
    "/notifications/preferences",
    { hidePreview: true },
    200,
    f.memberToken,
  );
  await f.call(
    "POST",
    `/comments/${f.collection}/1`,
    { body: "Секретная зарплата 500k", mentionUserIds: [f.member.id] },
    201,
  );
  await worker.drainOnce();
  assert.equal(delivered.length, 1);
  const decryptedPrivate = JSON.parse(
    decryptWebPushPayload(
      Buffer.from(delivered[0].body),
      subscriber.privateKey,
      subscriber.auth,
    ).toString("utf8"),
  );
  assert.equal(decryptedPrivate.title, "Новое уведомление");
  assert.ok(!decryptedPrivate.body.includes("500k"));

  // 8. Category mute prevents outbox enqueueing.
  delivered.length = 0;
  await f.call(
    "PUT",
    "/notifications/preferences",
    { hidePreview: false, categories: { mention: false } },
    200,
    f.memberToken,
  );
  await f.call(
    "POST",
    `/comments/${f.collection}/1`,
    { body: "Не должно уйти пушем", mentionUserIds: [f.member.id] },
    201,
  );
  await worker.drainOnce();
  assert.equal(delivered.length, 0);

  // Re-enable mention category for remaining tests.
  await f.call(
    "PUT",
    "/notifications/preferences",
    { categories: { mention: true } },
    200,
    f.memberToken,
  );

  // 9. 410 Gone automatically deletes expired subscription.
  nextStatus = 410;
  await f.call(
    "POST",
    `/comments/${f.collection}/1`,
    { body: "Триггер 410", mentionUserIds: [f.member.id] },
    201,
  );
  await worker.drainOnce();
  const remaining = await f.call(
    "GET",
    "/notifications/push/subscriptions",
    undefined,
    200,
    f.memberToken,
  );
  assert.equal(remaining.data.length, 0);
});
