import type { EventHandler } from "h3";
import type { ItemsService } from "./items.js";
import type { PluginStorage } from "./storage.js";
import type { RecordNotifications } from "./notifications.js";
import type { PluginSettingsValues } from "@asmblyr-collaborative/contracts";

export interface EndpointActor {
  readonly id: string;
  readonly kind: "user" | "service";
  readonly displayName?: string;
  /** Populated when the plugin has the identity.policies capability. */
  readonly policyIds?: readonly string[];
  /** Populated when the plugin has the identity.policies capability. */
  readonly superuser?: boolean;
  /** Populated for human users when the plugin has the identity.email capability. */
  readonly email?: string;
}

export interface PluginSecrets {
  /** Reads an encrypted secret declared in this plugin's settings. Requires secrets.own. */
  get(key: string): Promise<string | null>;
}

export interface PluginInvoker {
  /** Invokes a POST endpoint of another plugin under the current caller's Access. Requires plugins.invoke. */
  invoke<T = unknown>(
    namespace: string,
    path: string,
    input?: unknown,
  ): Promise<T>;
}

export interface EndpointLogger {
  info(message: string, details?: Record<string, unknown>): void;
  warn(message: string, details?: Record<string, unknown>): void;
  error(message: string, details?: Record<string, unknown>): void;
}

export interface AsmblyrContext {
  readonly actor: EndpointActor;
  readonly requestId: string;
  readonly logger: EndpointLogger;
  readonly items: ItemsService;
  /** Requires storage.own and a namespace. Domain authorization belongs to the endpoint. */
  readonly storage?: PluginStorage;
  readonly settings?: Readonly<PluginSettingsValues>;
  /** Encrypted secrets declared in server/settings.ts; requires secrets.own. */
  readonly secrets?: PluginSecrets;
  /** Record subscriptions and inbox publication; requires notifications. */
  readonly notifications?: RecordNotifications;
  /** In-process invocation of other plugins under caller Access; requires plugins.invoke. */
  readonly plugins?: PluginInvoker;
  /** Verified namespace of the calling plugin when invoked via context.plugins.invoke, or null for direct HTTP. */
  readonly callerPlugin?: string | null;
  /** Holds a readable target row while updating related plugin data atomically. */
  readonly withRecord?: <T>(
    collection: string,
    id: string | number,
    run: (context: AsmblyrContext) => Promise<T>,
  ) => Promise<T>;
}

export type EndpointHandler = EventHandler;

export interface EndpointDefinition {
  readonly method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** Core path without /api. The first segment belongs to this plugin. */
  readonly path: string;
  readonly handler: EndpointHandler;
}
