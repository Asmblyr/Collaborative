import type { NavigationSettings } from "@asmblyr-collaborative/contracts";
import type { Knex } from "knex";
import { securityEvent } from "../auth/security-events.js";
import { normalizeStoredNavigationSettings } from "./navigation.js";

const NAVIGATION_SETTINGS_KEY = "navigation";

export async function loadNavigationSettings(
  database: Knex,
): Promise<NavigationSettings> {
  const row = await database("asmblyr_settings")
    .withSchema("public")
    .where({ key: NAVIGATION_SETTINGS_KEY })
    .first("value");
  return normalizeStoredNavigationSettings(row?.value);
}

export async function saveNavigationSettings(
  database: Knex,
  actorId: string,
  value: NavigationSettings,
): Promise<void> {
  await database.transaction(async (trx) => {
    await trx("asmblyr_settings")
      .withSchema("public")
      .insert({
        key: NAVIGATION_SETTINGS_KEY,
        value: JSON.stringify(value),
      })
      .onConflict("key")
      .merge({
        value: JSON.stringify(value),
        updated_at: trx.fn.now(),
      });
    await securityEvent(trx, actorId, "settings.navigation.update", actorId, {
      extensionMode: value.extensionMode,
      iconStyle: value.iconStyle,
      extensionOverrideCount: Object.keys(value.extensions).length,
      collectionIconCount: Object.keys(value.collectionIcons).length,
    });
  });
}
