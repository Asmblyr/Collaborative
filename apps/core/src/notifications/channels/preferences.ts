import type { Knex } from "knex";
import {
  isNotificationCategory,
  notificationCategories,
  type NotificationCategory,
  type NotificationCategoryPreferences,
  type NotificationPreferences,
  type NotificationPreferencesPatch,
} from "@asmblyr-collaborative/contracts";
import { ItemError } from "../../items/validation.js";

export const preferencesTable = "asmblyr_notification_preferences";

interface PreferencesRow {
  user_id: string;
  web_push_enabled: boolean;
  browser_alerts_enabled: boolean;
  hide_preview: boolean;
  categories: Record<string, unknown> | null;
}

export function defaultCategoryPreferences(): NotificationCategoryPreferences {
  const result = {} as NotificationCategoryPreferences;
  for (const category of notificationCategories) {
    result[category] = true;
  }
  return result;
}

export function defaultNotificationPreferences(): NotificationPreferences {
  return {
    webPushEnabled: true,
    browserAlertsEnabled: true,
    hidePreview: false,
    categories: defaultCategoryPreferences(),
  };
}

function normalizeCategories(
  raw: Record<string, unknown> | null | undefined,
): NotificationCategoryPreferences {
  const result = defaultCategoryPreferences();
  if (!raw || typeof raw !== "object") {
    return result;
  }
  for (const category of notificationCategories) {
    if (typeof raw[category] === "boolean") {
      result[category] = raw[category] as boolean;
    }
  }
  return result;
}

export function parseNotificationPreferencesPatch(
  raw: unknown,
): NotificationPreferencesPatch {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new ItemError("Invalid notification preferences payload", 400);
  }
  const body = raw as Record<string, unknown>;
  const allowedKeys = new Set([
    "webPushEnabled",
    "browserAlertsEnabled",
    "hidePreview",
    "categories",
  ]);
  for (const key of Object.keys(body)) {
    if (!allowedKeys.has(key)) {
      throw new ItemError(`Unknown preference "${key}"`, 400);
    }
  }

  const patch: NotificationPreferencesPatch = {};
  if (body.webPushEnabled !== undefined) {
    if (typeof body.webPushEnabled !== "boolean") {
      throw new ItemError("webPushEnabled must be a boolean", 400);
    }
    patch.webPushEnabled = body.webPushEnabled;
  }
  if (body.browserAlertsEnabled !== undefined) {
    if (typeof body.browserAlertsEnabled !== "boolean") {
      throw new ItemError("browserAlertsEnabled must be a boolean", 400);
    }
    patch.browserAlertsEnabled = body.browserAlertsEnabled;
  }
  if (body.hidePreview !== undefined) {
    if (typeof body.hidePreview !== "boolean") {
      throw new ItemError("hidePreview must be a boolean", 400);
    }
    patch.hidePreview = body.hidePreview;
  }
  if (body.categories !== undefined) {
    if (
      !body.categories ||
      typeof body.categories !== "object" ||
      Array.isArray(body.categories)
    ) {
      throw new ItemError("categories must be an object", 400);
    }
    const categories: Partial<NotificationCategoryPreferences> = {};
    for (const [key, value] of Object.entries(
      body.categories as Record<string, unknown>,
    )) {
      if (!isNotificationCategory(key)) {
        throw new ItemError(`Unknown notification category "${key}"`, 400);
      }
      if (typeof value !== "boolean") {
        throw new ItemError(`Category "${key}" must be a boolean`, 400);
      }
      categories[key] = value;
    }
    patch.categories = categories;
  }

  if (!Object.keys(patch).length) {
    throw new ItemError("Expected at least one preference field", 400);
  }
  return patch;
}

export async function getNotificationPreferences(
  db: Knex | Knex.Transaction,
  userId: string,
): Promise<NotificationPreferences> {
  const row = await db<PreferencesRow>(preferencesTable)
    .where({ user_id: userId })
    .first();
  if (!row) {
    return defaultNotificationPreferences();
  }
  return {
    webPushEnabled: row.web_push_enabled,
    browserAlertsEnabled: row.browser_alerts_enabled,
    hidePreview: row.hide_preview,
    categories: normalizeCategories(row.categories),
  };
}

export async function updateNotificationPreferences(
  db: Knex,
  userId: string,
  rawPatch: unknown,
): Promise<NotificationPreferences> {
  const patch = parseNotificationPreferencesPatch(rawPatch);
  const current = await getNotificationPreferences(db, userId);
  const next: NotificationPreferences = {
    webPushEnabled: patch.webPushEnabled ?? current.webPushEnabled,
    browserAlertsEnabled:
      patch.browserAlertsEnabled ?? current.browserAlertsEnabled,
    hidePreview: patch.hidePreview ?? current.hidePreview,
    categories: {
      ...current.categories,
      ...(patch.categories ?? {}),
    },
  };

  await db(preferencesTable)
    .insert({
      user_id: userId,
      web_push_enabled: next.webPushEnabled,
      browser_alerts_enabled: next.browserAlertsEnabled,
      hide_preview: next.hidePreview,
      categories: JSON.stringify(next.categories),
      updated_at: db.fn.now(),
    })
    .onConflict("user_id")
    .merge({
      web_push_enabled: next.webPushEnabled,
      browser_alerts_enabled: next.browserAlertsEnabled,
      hide_preview: next.hidePreview,
      categories: JSON.stringify(next.categories),
      updated_at: db.fn.now(),
    });

  return next;
}

export function isCategoryEnabled(
  preferences: NotificationPreferences,
  category: NotificationCategory,
): boolean {
  return preferences.categories[category] !== false;
}
