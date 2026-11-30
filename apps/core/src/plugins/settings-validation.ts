import { z } from "@asmblyr-collaborative/kit/actions";
import type {
  PluginSettingField,
  PluginSettingsDefinition,
  PluginSettingsValues,
} from "@asmblyr-collaborative/contracts";
import { EndpointError } from "@asmblyr-collaborative/kit";

const label = {
  label: z.string().trim().min(1).max(120),
  description: z.string().max(1000).optional(),
};
const field = z.discriminatedUnion("type", [
  z.strictObject({
    ...label,
    type: z.literal("boolean"),
    default: z.boolean(),
  }),
  z.strictObject({
    ...label,
    type: z.literal("string"),
    default: z.string(),
    maxLength: z.number().int().min(1).max(10000),
  }),
  z.strictObject({
    ...label,
    type: z.literal("json"),
    default: z.string(),
    maxLength: z.number().int().min(2).max(32000),
  }),
  z.strictObject({
    ...label,
    type: z.literal("secret"),
    maxLength: z.number().int().min(1).max(65536),
  }),
  z.strictObject({
    ...label,
    type: z.literal("number"),
    default: z.number(),
    min: z.number(),
    max: z.number(),
    integer: z.boolean().optional(),
  }),
  z.strictObject({
    ...label,
    type: z.literal("select"),
    default: z.string(),
    options: z
      .array(
        z.strictObject({
          value: z.string().min(1).max(100),
          label: z.string().min(1).max(120),
        }),
      )
      .min(1)
      .max(50),
  }),
]);
const definitionSchema = z.strictObject({
  title: z.string().trim().min(1).max(120),
  description: z.string().max(2000).optional(),
  fields: z.record(
    z
      .string()
      .regex(/^[a-z][a-zA-Z0-9_]{0,63}$/)
      .refine(
        (key) => !["constructor", "prototype", "__proto__"].includes(key),
      ),
    field,
  ),
});

function validJsonString(value: unknown, maxLength: number): boolean {
  if (typeof value !== "string" || value.length > maxLength) {
    return false;
  }
  try {
    JSON.parse(value);
    return true;
  } catch {
    return false;
  }
}

function validValue(field: PluginSettingField, value: unknown): boolean {
  switch (field.type) {
    case "boolean":
      return typeof value === "boolean";
    case "string":
      return typeof value === "string" && value.length <= field.maxLength;
    case "json":
      return validJsonString(value, field.maxLength);
    case "secret":
      return false;
    case "number":
      return (
        typeof value === "number" &&
        Number.isFinite(value) &&
        value >= field.min &&
        value <= field.max &&
        (!field.integer || Number.isSafeInteger(value))
      );
    case "select":
      return (
        typeof value === "string" &&
        field.options.some((entry) => entry.value === value)
      );
  }
}

export function parseSettingsDefinition(
  value: unknown,
): PluginSettingsDefinition {
  const definition = definitionSchema.parse(value);
  const fields = Object.values(definition.fields);
  if (!fields.length || fields.length > 40) {
    throw new Error("Declare 1–40 plugin settings");
  }
  for (const field of fields) {
    if (field.type === "secret") {
      continue;
    }
    if (!validValue(field, field.default)) {
      throw new Error(`Invalid default: ${field.label}`);
    }
    if (
      field.type === "select" &&
      new Set(field.options.map((entry) => entry.value)).size !==
        field.options.length
    ) {
      throw new Error(`Duplicate setting options: ${field.label}`);
    }
  }
  return definition;
}

export function validateSettingsValues(
  definition: PluginSettingsDefinition,
  input: unknown,
): PluginSettingsValues {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new EndpointError(
      400,
      "PLUGIN_SETTINGS_INVALID",
      "Ожидается объект настроек",
    );
  }
  const values = input as Record<string, unknown>;
  const nonSecretEntries = Object.entries(definition.fields).filter(
    ([, entry]) => entry.type !== "secret",
  );
  const allowedKeys = new Set(nonSecretEntries.map(([key]) => key));
  if (Object.keys(values).some((key) => !allowedKeys.has(key))) {
    throw new EndpointError(
      400,
      "PLUGIN_SETTINGS_INVALID",
      "Неизвестная настройка плагина",
    );
  }
  const result: PluginSettingsValues = {};
  for (const [key, field] of nonSecretEntries) {
    const value = values[key];
    if (!Object.hasOwn(values, key) || !validValue(field, value)) {
      throw new EndpointError(
        400,
        "PLUGIN_SETTINGS_INVALID",
        `Недопустимое значение: ${field.label}`,
      );
    }
    result[key] = value as PluginSettingsValues[string];
  }
  if (JSON.stringify(result).length > 64_000) {
    throw new EndpointError(
      400,
      "PLUGIN_SETTINGS_INVALID",
      "Настройки слишком велики",
    );
  }
  return result;
}

export function resolveSettingsValues(
  definition: PluginSettingsDefinition,
  saved: PluginSettingsValues = {},
): PluginSettingsValues {
  const values = Object.fromEntries(
    Object.entries(definition.fields)
      .filter(([, field]) => field.type !== "secret")
      .map(([key, field]) => [
        key,
        Object.hasOwn(saved, key)
          ? saved[key]
          : (field as Exclude<PluginSettingField, { type: "secret" }>).default,
      ]),
  );
  return validateSettingsValues(definition, values);
}
