import { randomUUID } from "node:crypto";
import type { Knex } from "knex";
import type {
  PluginSettingField,
  PluginSettingsDefinition,
} from "@asmblyr/quorum-contracts";
import { EndpointError, type PluginSecrets } from "@asmblyr/quorum-kit";
import { assertConnectionEncryption } from "../connections/vault.js";
import type { IntegrationService } from "../integrations/service.js";
import {
  integrationError,
  normalizeEncryption,
  type IntegrationRow,
} from "../integrations/types.js";
import type { Ciphertext } from "../secrets/cipher.js";
import { requireCapability } from "./capabilities.js";
import type { LoadedPlugin } from "./definition.js";

const pluginSecretsTable = "asmblyr_plugin_setting_secrets";

interface PluginSecretRow {
  plugin_name: string;
  secret_key: string;
  ciphertext: Ciphertext;
  updated_by: string | null;
  updated_at: string;
}

export type PluginSecretField = Extract<PluginSettingField, { type: "secret" }>;

function secretAad(pluginName: string, secretKey: string): string {
  return `asmblyr/plugin-secret/v1/${pluginName}/${secretKey}`;
}

export function pluginSecretFields(
  definition?: PluginSettingsDefinition,
): [string, PluginSecretField][] {
  if (!definition) {
    return [];
  }
  return Object.entries(definition.fields).filter(
    (entry): entry is [string, PluginSecretField] => entry[1].type === "secret",
  );
}

export async function hasPluginSecrets(db: Knex): Promise<boolean> {
  const row = await db(pluginSecretsTable)
    .withSchema("public")
    .first("plugin_name");
  return Boolean(row);
}

export async function countPluginSecrets(db: Knex): Promise<number> {
  const row = await db(pluginSecretsTable)
    .withSchema("public")
    .count("secret_key as count")
    .first();
  return Number(row?.count ?? 0);
}

export async function pluginSecretsConfigured(
  db: Knex,
  plugin: LoadedPlugin,
): Promise<Record<string, boolean> | undefined> {
  const declared = pluginSecretFields(plugin.settings);
  if (!declared.length) {
    return undefined;
  }
  const rows = await db<PluginSecretRow>(pluginSecretsTable)
    .withSchema("public")
    .where({ plugin_name: plugin.name })
    .select("secret_key");
  const stored = new Set(rows.map((row) => row.secret_key));
  return Object.fromEntries(declared.map(([key]) => [key, stored.has(key)]));
}

export function validatePluginSecretInputs(
  definition: PluginSettingsDefinition,
  input: unknown,
): Record<string, string | null> {
  if (input === undefined) {
    return {};
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new EndpointError(
      400,
      "PLUGIN_SETTINGS_INVALID",
      "Ожидается объект секретов плагина",
    );
  }
  const declared = new Map(pluginSecretFields(definition));
  const result: Record<string, string | null> = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    const field = declared.get(key);
    if (!field) {
      throw new EndpointError(
        400,
        "PLUGIN_SETTINGS_INVALID",
        "Неизвестный секрет плагина",
      );
    }
    if (value === undefined) {
      continue;
    }
    if (value === null || value === "") {
      result[key] = null;
      continue;
    }
    if (typeof value !== "string" || value.length > field.maxLength) {
      throw new EndpointError(
        400,
        "PLUGIN_SETTINGS_INVALID",
        `Недопустимое значение секрета: ${field.label}`,
      );
    }
    result[key] = value;
  }
  return result;
}

export async function savePluginSecrets(
  trx: Knex,
  integrationSettings: IntegrationService | null,
  plugin: LoadedPlugin,
  secretsInput: Record<string, string | null>,
  actorId: string,
): Promise<string[]> {
  const entries = Object.entries(secretsInput);
  if (!entries.length) {
    return [];
  }
  requireCapability(plugin, "secrets.own");
  if (!integrationSettings) {
    throw integrationError("integration_configuration_invalid", 503);
  }

  const row = (await integrationSettings
    .table(trx)
    .where({ id: 1 })
    .forUpdate()
    .first())!;
  if (!row) {
    throw integrationError("integration_configuration_invalid", 503);
  }

  const writes = entries.filter(([, value]) => typeof value === "string");
  if (writes.length) {
    await assertConnectionEncryption(integrationSettings, row, trx);
  }

  const encryption = integrationSettings.encryptionValue(row);
  let encryptedAny = false;
  const changed: string[] = [];

  for (const [secretKey, value] of entries) {
    if (value === null) {
      const removed = await trx(pluginSecretsTable)
        .withSchema("public")
        .where({ plugin_name: plugin.name, secret_key: secretKey })
        .delete();
      if (removed > 0) {
        changed.push(secretKey);
      }
      continue;
    }
    const cipher = integrationSettings.providers.cipher(encryption);
    const ciphertext = await cipher.encrypt(
      value,
      secretAad(plugin.name, secretKey),
    );
    await trx(pluginSecretsTable)
      .withSchema("public")
      .insert({
        plugin_name: plugin.name,
        secret_key: secretKey,
        ciphertext: JSON.stringify(ciphertext) as never,
        updated_by: actorId,
        updated_at: trx.fn.now(),
      })
      .onConflict(["plugin_name", "secret_key"])
      .merge({
        ciphertext: JSON.stringify(ciphertext) as never,
        updated_by: actorId,
        updated_at: trx.fn.now(),
      });
    encryptedAny = true;
    changed.push(secretKey);
  }

  if (encryptedAny) {
    const nextValues = { ...row.values, encryption };
    await integrationSettings
      .table(trx)
      .where({ id: 1 })
      .update({
        values: JSON.stringify(nextValues) as never,
        revision: randomUUID(),
      });
  }

  return changed;
}

export function createPluginSecretsReader(
  db: Knex,
  integrationSettings: IntegrationService | null,
  plugin: LoadedPlugin,
): PluginSecrets | undefined {
  if (!plugin.capabilities?.includes("secrets.own")) {
    return undefined;
  }
  const declared = new Set(pluginSecretFields(plugin.settings).map(([k]) => k));
  if (!declared.size) {
    return undefined;
  }
  return Object.freeze({
    async get(key: string): Promise<string | null> {
      requireCapability(plugin, "secrets.own");
      if (!declared.has(key)) {
        throw new EndpointError(
          403,
          "PLUGIN_SECRET_DENIED",
          `Секрет плагина не объявлен: ${key}`,
        );
      }
      if (!integrationSettings) {
        throw integrationError("integration_configuration_invalid", 503);
      }
      const secret = await db<PluginSecretRow>(pluginSecretsTable)
        .withSchema("public")
        .where({ plugin_name: plugin.name, secret_key: key })
        .first();
      if (!secret) {
        return null;
      }
      const row = await integrationSettings.row();
      await assertConnectionEncryption(integrationSettings, row, db, true);
      const stored = normalizeEncryption(row.values.encryption);
      return integrationSettings.providers
        .cipher(stored)
        .decrypt(secret.ciphertext, secretAad(plugin.name, key));
    },
  });
}

export async function rotatePluginSecrets(
  trx: Knex,
  settings: IntegrationService,
  old: IntegrationRow,
  next: IntegrationRow,
  deadline: number,
): Promise<void> {
  const previous = settings.providers.cipher(
    normalizeEncryption(old.values.encryption),
  );
  const cipher = settings.providers.cipher(
    normalizeEncryption(next.values.encryption),
  );
  const rows = await trx<PluginSecretRow>(pluginSecretsTable)
    .withSchema("public")
    .select();
  for (const row of rows) {
    if (Date.now() > deadline) {
      throw integrationError("integration_connection_failed", 503);
    }
    const aad = secretAad(row.plugin_name, row.secret_key);
    const plaintext = await previous.decrypt(row.ciphertext, aad);
    const ciphertext = await cipher.encrypt(plaintext, aad);
    await trx(pluginSecretsTable)
      .withSchema("public")
      .where({
        plugin_name: row.plugin_name,
        secret_key: row.secret_key,
      })
      .update({
        ciphertext: JSON.stringify(ciphertext) as never,
        updated_at: trx.fn.now(),
      });
  }
}
