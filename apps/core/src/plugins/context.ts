import type {
  AsmblyrContext,
  EndpointLogger,
} from "@asmblyr-collaborative/kit";
import type { Knex } from "knex";
import type { IntegrationService } from "../integrations/service.js";
import { requireGrant, type Access } from "../permissions/access.js";
import type { MutationFactory } from "../items/mutation-context.js";
import { lockedCollectionSchema } from "../items/schema-repository.js";
import { ItemError, parseItemId } from "../items/validation.js";
import type { PluginActions } from "./actions.js";
import type { LoadedPlugin } from "./definition.js";
import { capabilityItems, requireCapability } from "./capabilities.js";
import { createPluginInvoker } from "./invoke.js";
import { createItemsService } from "./items.js";
import { createPluginSecretsReader } from "./secrets-repository.js";
import { createPluginStorage } from "./storage.js";
import { pluginSettingsValues } from "./settings-repository.js";
import { pluginActor } from "./actor.js";
import { pluginCollectionName, pluginItemId } from "./items-input.js";
import { pluginNotifications } from "../notifications/plugin-context.js";

export interface PluginContextOptions {
  integrationSettings?: IntegrationService | null;
  plugins?: readonly LoadedPlugin[];
  actions?: PluginActions;
  callerPlugin?: string | null;
  depth?: number;
}

export async function createPluginContext(
  database: Knex,
  access: Access,
  plugin: LoadedPlugin,
  runtime: { requestId: string; logger: EndpointLogger },
  mutations: MutationFactory,
  options: PluginContextOptions = {},
): Promise<AsmblyrContext> {
  const actor = await pluginActor(
    database,
    access.principal,
    plugin.capabilities ?? [],
  );
  const secrets = createPluginSecretsReader(
    database,
    options.integrationSettings ?? null,
    plugin,
  );
  const depth = options.depth ?? 0;
  const invoker = options.plugins
    ? createPluginInvoker({
        plugins: options.plugins,
        callerPlugin: plugin,
        access,
        requestId: runtime.requestId,
        logger: runtime.logger,
        depth,
        actions: options.actions,
        buildTargetContext: (targetPlugin, targetAccess, targetRuntime) =>
          createPluginContext(
            database,
            targetAccess,
            targetPlugin,
            {
              requestId: targetRuntime.requestId,
              logger: targetRuntime.logger,
            },
            mutations,
            {
              ...options,
              callerPlugin: targetRuntime.callerPlugin,
              depth: targetRuntime.depth,
            },
          ),
      })
    : undefined;

  return Object.freeze({
    ...runtime,
    actor,
    items: capabilityItems(
      plugin,
      createItemsService(database, access, mutations),
    ),
    storage: createPluginStorage(database, access, plugin, runtime.requestId),
    settings: await pluginSettingsValues(database, plugin),
    ...(secrets ? { secrets } : {}),
    ...(invoker ? { plugins: invoker } : {}),
    callerPlugin: options.callerPlugin ?? null,
    notifications: pluginNotifications(database, access, plugin),
    async withRecord<T>(
      collection: string,
      id: string | number,
      run: (context: AsmblyrContext) => Promise<T>,
    ): Promise<T> {
      requireCapability(plugin, "items.read");
      const name = pluginCollectionName(collection);
      const inputId = pluginItemId(id);
      requireGrant(access, name, "read");
      return database.transaction(async (transaction) => {
        const { settings } = await lockedCollectionSchema(transaction, name);
        const key = settings.primaryKey;
        const itemId = parseItemId(inputId, key.type);
        const row = await transaction(name)
          .withSchema("public")
          .where(key.name, itemId)
          .select(key.name)
          .forShare()
          .first();
        if (!row) {
          throw new ItemError("Item not found", 404);
        }

        // Use the ordinary reader too, including any future row authorization.
        await createItemsService(transaction, access).get(name, itemId, {
          fields: [],
        });
        const context = await createPluginContext(
          transaction,
          access,
          plugin,
          runtime,
          mutations,
          options,
        );
        return run(context);
      });
    },
  });
}
