import {
  AdaptiveCardValidationError,
  isNotificationCategory,
  validateAdaptiveCard,
  type AdaptiveCard,
  type AdaptiveCardElement,
  type NotificationCategory,
} from "@asmblyr-collaborative/contracts";
import {
  EndpointError,
  type NotificationActionBinding,
  type NotificationAudience,
  type RecordNotificationInput,
  type RecordNotificationUpdate,
} from "@asmblyr-collaborative/kit";
import { ItemError } from "../items/validation.js";

const uuidPattern =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const eventIdPattern = /^[a-zA-Z0-9_-]{1,128}$/;
const panelIdPattern = /^[a-z][a-z0-9-]{0,63}$/;
const allowedMethods = new Set(["POST", "PUT", "PATCH"]);
const allowedAudiences = new Set<NotificationAudience>([
  "subscribers",
  "mentions",
  "subscribers_and_mentions",
]);
const MAX_MENTIONS = 20;
const MAX_BINDING_DATA_BYTES = 8_192;
const MAX_ACTION_INPUTS_BYTES = 16_384;

export interface ValidatedNotificationInput {
  collection: string;
  item: string;
  eventId: string;
  panelId: string | null;
  targetId: string | null;
  category: NotificationCategory | undefined;
  title: string | null;
  preview: string;
  card: AdaptiveCard | null;
  actionBindings: Record<string, NotificationActionBinding> | null;
  audience: NotificationAudience;
  mentionUserIds: string[];
}

export interface ValidatedNotificationUpdate {
  preview?: string;
  title?: string | null;
  card?: AdaptiveCard | null;
  actionBindings?: Record<string, NotificationActionBinding> | null;
}

function invalid(message: string): never {
  throw new EndpointError(400, "INVALID_NOTIFICATION", message);
}

function validateCardOrThrow(card: unknown): AdaptiveCard {
  try {
    return validateAdaptiveCard(card);
  } catch (error) {
    if (error instanceof AdaptiveCardValidationError) {
      invalid(error.message);
    }
    throw error;
  }
}

export function validateActionBindingPath(
  source: string,
  rawPath: unknown,
): string {
  if (
    typeof rawPath !== "string" ||
    !rawPath.startsWith("/") ||
    rawPath.length > 256
  ) {
    invalid("Action binding path must be a relative path starting with /");
  }
  if (/[\0-\x1f\x7f\\?#]/.test(rawPath) || rawPath.includes("//")) {
    invalid("Action binding path contains disallowed characters");
  }
  let decoded: string;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    invalid("Action binding path contains invalid URL encoding");
  }
  const segments = decoded.split("/");
  if (segments.some((segment) => segment === "." || segment === "..")) {
    invalid("Action binding path cannot contain path traversal");
  }
  const prefix = `/${source}/`;
  if (!rawPath.startsWith(prefix) || !decoded.startsWith(prefix)) {
    invalid(`Action binding path must stay within /${source}/`);
  }
  return rawPath;
}

function validateActionBindings(
  source: string,
  card: AdaptiveCard | null,
  rawBindings: unknown,
): Record<string, NotificationActionBinding> | null {
  const executeIds = new Set(
    (card?.actions ?? [])
      .filter((action) => action.type === "Action.Execute")
      .map((action) => action.id),
  );
  if (rawBindings === undefined || rawBindings === null) {
    if (executeIds.size > 0) {
      invalid("Action.Execute actions require matching actionBindings");
    }
    return null;
  }
  if (typeof rawBindings !== "object" || Array.isArray(rawBindings)) {
    invalid("actionBindings must be an object");
  }
  const record = rawBindings as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length !== executeIds.size) {
    invalid("actionBindings keys must match Action.Execute ids");
  }
  const result: Record<string, NotificationActionBinding> = {};
  for (const key of keys) {
    if (!executeIds.has(key)) {
      invalid(`Unknown action binding "${key}"`);
    }
    const raw = record[key];
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      invalid(`Invalid action binding "${key}"`);
    }
    const entry = raw as Record<string, unknown>;
    for (const prop of Object.keys(entry)) {
      if (!["method", "path", "data", "markReadOnSuccess"].includes(prop)) {
        invalid(`Unsupported property "${prop}" in action binding "${key}"`);
      }
    }
    if (typeof entry.method !== "string" || !allowedMethods.has(entry.method)) {
      invalid(`Action binding "${key}" requires method POST, PUT, or PATCH`);
    }
    const path = validateActionBindingPath(source, entry.path);
    let data: Record<string, unknown> | undefined;
    if (entry.data !== undefined) {
      if (
        !entry.data ||
        typeof entry.data !== "object" ||
        Array.isArray(entry.data)
      ) {
        invalid(`Action binding "${key}".data must be an object`);
      }
      const serialized = JSON.stringify(entry.data);
      if (Buffer.byteLength(serialized) > MAX_BINDING_DATA_BYTES) {
        invalid(`Action binding "${key}".data exceeds size limit`);
      }
      data = JSON.parse(serialized) as Record<string, unknown>;
    }
    if (
      entry.markReadOnSuccess !== undefined &&
      typeof entry.markReadOnSuccess !== "boolean"
    ) {
      invalid(`Action binding "${key}".markReadOnSuccess must be a boolean`);
    }
    result[key] = {
      method: entry.method as "POST" | "PUT" | "PATCH",
      path,
      ...(data ? { data } : {}),
      ...(entry.markReadOnSuccess !== undefined
        ? { markReadOnSuccess: entry.markReadOnSuccess }
        : {}),
    };
  }
  return result;
}

export function validateNotificationInput(
  input: RecordNotificationInput,
  source: string,
): ValidatedNotificationInput {
  if (!eventIdPattern.test(input.eventId)) {
    invalid("Invalid notification eventId");
  }
  let panelId: string | null = null;
  if (input.panelId !== undefined) {
    if (
      typeof input.panelId !== "string" ||
      !panelIdPattern.test(input.panelId)
    ) {
      invalid("Invalid notification panelId");
    }
    panelId = input.panelId;
  }
  let targetId: string | null = null;
  if (input.targetId !== undefined) {
    if (
      typeof input.targetId !== "string" ||
      !input.targetId ||
      input.targetId.length > 128
    ) {
      invalid("Invalid notification targetId");
    }
    targetId = input.targetId;
  }
  let category: NotificationCategory | undefined;
  if (input.category !== undefined) {
    if (!isNotificationCategory(input.category)) {
      invalid("Invalid notification category");
    }
    category = input.category;
  }
  let title: string | null = null;
  if (input.title !== undefined) {
    if (
      typeof input.title !== "string" ||
      !input.title.trim() ||
      input.title.length > 160
    ) {
      invalid("Invalid notification title");
    }
    title = input.title.trim();
  }
  if (
    typeof input.preview !== "string" ||
    !input.preview.trim() ||
    input.preview.length > 300
  ) {
    invalid("Invalid notification preview");
  }
  const audience: NotificationAudience = input.audience ?? "subscribers";
  if (!allowedAudiences.has(audience)) {
    invalid("Invalid notification audience");
  }
  const mentionUserIds: string[] = [];
  if (input.mentionUserIds !== undefined) {
    if (
      !Array.isArray(input.mentionUserIds) ||
      input.mentionUserIds.length > MAX_MENTIONS
    ) {
      invalid(`mentionUserIds accepts at most ${MAX_MENTIONS} UUIDs`);
    }
    const seen = new Set<string>();
    for (const id of input.mentionUserIds) {
      if (typeof id !== "string" || !uuidPattern.test(id)) {
        invalid("mentionUserIds must contain valid UUIDs");
      }
      const normalized = id.toLowerCase();
      if (!seen.has(normalized)) {
        seen.add(normalized);
        mentionUserIds.push(normalized);
      }
    }
  }
  const card =
    input.card !== undefined ? validateCardOrThrow(input.card) : null;
  const actionBindings = validateActionBindings(
    source,
    card,
    input.actionBindings,
  );
  return {
    collection: input.collection,
    item: input.item,
    eventId: input.eventId,
    panelId,
    targetId,
    category,
    title,
    preview: input.preview.trim(),
    card,
    actionBindings,
    audience,
    mentionUserIds,
  };
}

export function validateNotificationUpdate(
  previewOrPatch: string | RecordNotificationUpdate,
  source: string,
): ValidatedNotificationUpdate {
  if (typeof previewOrPatch === "string") {
    if (!previewOrPatch.trim() || previewOrPatch.length > 300) {
      invalid("Invalid notification preview");
    }
    return { preview: previewOrPatch.trim() };
  }
  if (
    !previewOrPatch ||
    typeof previewOrPatch !== "object" ||
    Array.isArray(previewOrPatch)
  ) {
    invalid("Invalid notification update payload");
  }
  const patch: ValidatedNotificationUpdate = {};
  if (previewOrPatch.preview !== undefined) {
    if (
      typeof previewOrPatch.preview !== "string" ||
      !previewOrPatch.preview.trim() ||
      previewOrPatch.preview.length > 300
    ) {
      invalid("Invalid notification preview");
    }
    patch.preview = previewOrPatch.preview.trim();
  }
  if (previewOrPatch.title !== undefined) {
    if (previewOrPatch.title === null) {
      patch.title = null;
    } else if (
      typeof previewOrPatch.title !== "string" ||
      !previewOrPatch.title.trim() ||
      previewOrPatch.title.length > 160
    ) {
      invalid("Invalid notification title");
    } else {
      patch.title = previewOrPatch.title.trim();
    }
  }
  if (previewOrPatch.card !== undefined) {
    patch.card =
      previewOrPatch.card === null
        ? null
        : validateCardOrThrow(previewOrPatch.card);
    patch.actionBindings = validateActionBindings(
      source,
      patch.card,
      previewOrPatch.actionBindings,
    );
  } else if (previewOrPatch.actionBindings !== undefined) {
    invalid("Updating actionBindings requires supplying card");
  }
  if (!Object.keys(patch).length) {
    invalid("Empty notification update");
  }
  return patch;
}

function collectInputElements(
  elements: readonly AdaptiveCardElement[],
  target: Extract<
    AdaptiveCardElement,
    { type: "Input.Text" | "Input.ChoiceSet" | "Input.Toggle" }
  >[],
): void {
  for (const element of elements) {
    if (
      element.type === "Input.Text" ||
      element.type === "Input.ChoiceSet" ||
      element.type === "Input.Toggle"
    ) {
      target.push(element);
    } else if (element.type === "Container") {
      collectInputElements(element.items, target);
    } else if (element.type === "ColumnSet") {
      for (const column of element.columns) {
        collectInputElements(column.items, target);
      }
    }
  }
}

export function validateActionInputs(
  rawInputs: unknown,
  card: AdaptiveCard | null,
  associatedInputs: "auto" | "none" = "auto",
): Record<string, string | string[] | boolean> {
  if (associatedInputs === "none" || rawInputs === undefined) {
    if (associatedInputs !== "none" && card) {
      const definitions: Extract<
        AdaptiveCardElement,
        { type: "Input.Text" | "Input.ChoiceSet" | "Input.Toggle" }
      >[] = [];
      collectInputElements(card.body, definitions);
      for (const def of definitions) {
        if (
          (def.type === "Input.Text" || def.type === "Input.ChoiceSet") &&
          def.isRequired
        ) {
          throw new ItemError(`Required input "${def.id}" is missing`, 400);
        }
      }
    }
    return {};
  }
  if (!rawInputs || typeof rawInputs !== "object" || Array.isArray(rawInputs)) {
    throw new ItemError("Action inputs must be an object", 400);
  }
  if (Buffer.byteLength(JSON.stringify(rawInputs)) > MAX_ACTION_INPUTS_BYTES) {
    throw new ItemError("Action inputs exceed maximum size", 400);
  }
  const source = rawInputs as Record<string, unknown>;
  const definitions: Extract<
    AdaptiveCardElement,
    { type: "Input.Text" | "Input.ChoiceSet" | "Input.Toggle" }
  >[] = [];
  if (card) {
    collectInputElements(card.body, definitions);
  }
  const byId = new Map(definitions.map((def) => [def.id, def]));
  for (const key of Object.keys(source)) {
    if (!byId.has(key)) {
      throw new ItemError(`Unknown action input "${key}"`, 400);
    }
  }
  const validated: Record<string, string | string[] | boolean> = {};
  for (const def of definitions) {
    const value = source[def.id];
    if (def.type === "Input.Text") {
      if (value === undefined || value === "") {
        if (def.isRequired) {
          throw new ItemError(`Required input "${def.id}" is missing`, 400);
        }
        continue;
      }
      if (typeof value !== "string") {
        throw new ItemError(`Input "${def.id}" must be a string`, 400);
      }
      const trimmed = value.trim();
      if (def.isRequired && !trimmed) {
        throw new ItemError(`Required input "${def.id}" is empty`, 400);
      }
      const max = def.maxLength ?? 2000;
      if (value.length > max) {
        throw new ItemError(`Input "${def.id}" exceeds ${max} characters`, 400);
      }
      validated[def.id] = value;
    } else if (def.type === "Input.ChoiceSet") {
      const allowed = new Set(def.choices.map((choice) => choice.value));
      if (def.isMultiSelect) {
        if (value === undefined || (Array.isArray(value) && !value.length)) {
          if (def.isRequired) {
            throw new ItemError(`Required input "${def.id}" is missing`, 400);
          }
          continue;
        }
        if (
          !Array.isArray(value) ||
          value.some((item) => typeof item !== "string" || !allowed.has(item))
        ) {
          throw new ItemError(`Invalid selection for "${def.id}"`, 400);
        }
        validated[def.id] = [...new Set(value as string[])];
      } else {
        if (value === undefined || value === "") {
          if (def.isRequired) {
            throw new ItemError(`Required input "${def.id}" is missing`, 400);
          }
          continue;
        }
        if (typeof value !== "string" || !allowed.has(value)) {
          throw new ItemError(`Invalid selection for "${def.id}"`, 400);
        }
        validated[def.id] = value;
      }
    } else if (def.type === "Input.Toggle") {
      if (value === undefined) {
        continue;
      }
      if (typeof value === "boolean") {
        validated[def.id] = value;
      } else if (
        typeof value === "string" &&
        (value === (def.valueOn ?? "true") ||
          value === (def.valueOff ?? "false"))
      ) {
        validated[def.id] = value;
      } else {
        throw new ItemError(`Invalid toggle value for "${def.id}"`, 400);
      }
    }
  }
  return validated;
}
