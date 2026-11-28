import type { Knex } from "knex";
import {
  generateVapidKeys,
  validateP256PublicKey,
  validateVapidPrivateKey,
  type VapidKeyPair,
} from "./web-push-crypto.js";

const VAPID_SETTINGS_KEY = "notifications:vapid";

export interface VapidConfig extends VapidKeyPair {
  subject: string;
}

function resolveVapidSubject(
  env: NodeJS.ProcessEnv,
  browserOrigin?: string,
): string {
  const configured = env.PUSH_VAPID_SUBJECT?.trim();
  if (
    configured &&
    (configured.startsWith("mailto:") || configured.startsWith("https://"))
  ) {
    return configured;
  }
  if (browserOrigin && browserOrigin.startsWith("https://")) {
    return browserOrigin;
  }
  return "mailto:notifications@asmblyr.local";
}

function fromEnvironment(
  env: NodeJS.ProcessEnv,
  browserOrigin?: string,
): VapidConfig | null {
  const publicKey = env.PUSH_VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.PUSH_VAPID_PRIVATE_KEY?.trim();
  if (!publicKey && !privateKey) {
    return null;
  }
  if (!publicKey || !privateKey) {
    throw new Error(
      "Both PUSH_VAPID_PUBLIC_KEY and PUSH_VAPID_PRIVATE_KEY must be set",
    );
  }
  validateP256PublicKey(publicKey);
  validateVapidPrivateKey(privateKey);
  return {
    publicKey,
    privateKey,
    subject: resolveVapidSubject(env, browserOrigin),
  };
}

/**
 * Loads or atomically initializes the instance's VAPID keypair.
 * Environment variables take precedence; otherwise keys persist in asmblyr_settings.
 */
export async function resolveVapidConfig(
  db: Knex,
  env: NodeJS.ProcessEnv = process.env,
  browserOrigin?: string,
): Promise<VapidConfig> {
  const envConfig = fromEnvironment(env, browserOrigin);
  if (envConfig) {
    return envConfig;
  }

  const subject = resolveVapidSubject(env, browserOrigin);
  const existing = await db("asmblyr_settings")
    .withSchema("public")
    .where({ key: VAPID_SETTINGS_KEY })
    .first<{ value: Partial<VapidKeyPair> }>("value");

  if (existing?.value?.publicKey && existing?.value?.privateKey) {
    validateP256PublicKey(existing.value.publicKey);
    validateVapidPrivateKey(existing.value.privateKey);
    return {
      publicKey: existing.value.publicKey,
      privateKey: existing.value.privateKey,
      subject,
    };
  }

  const generated = generateVapidKeys();
  await db("asmblyr_settings")
    .withSchema("public")
    .insert({
      key: VAPID_SETTINGS_KEY,
      value: JSON.stringify(generated),
    })
    .onConflict("key")
    .ignore();

  const stored = await db("asmblyr_settings")
    .withSchema("public")
    .where({ key: VAPID_SETTINGS_KEY })
    .first<{ value: VapidKeyPair }>("value");

  return {
    publicKey: stored!.value.publicKey,
    privateKey: stored!.value.privateKey,
    subject,
  };
}
