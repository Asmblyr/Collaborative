import type { Knex } from "knex";
import type { ApplicationRow, OAuthApplications } from "./applications.js";
import { digest } from "./crypto.js";
import {
  findGrantBinding,
  grantBindingMatchesClient,
} from "./grant-bindings.js";
import { normalizeResourceUri } from "./resource-uri.js";

export function extractResourceIdentifier(source: unknown): string | undefined {
  if (!source || typeof source !== "object") {
    return undefined;
  }
  if (
    "resourceServer" in source &&
    source.resourceServer &&
    typeof (source.resourceServer as { identifier?: () => string })
      .identifier === "function"
  ) {
    return (source.resourceServer as { identifier: () => string }).identifier();
  }
  if ("resource" in source && typeof source.resource === "string") {
    return source.resource;
  }
  return undefined;
}

export function allowedResourceScopes(app: ApplicationRow): string[] {
  return [
    "openid",
    "profile",
    "email",
    ...(app.policy_managed ? ["groups"] : app.scopes),
    ...(app.allow_refresh_tokens ? ["offline_access"] : []),
  ];
}

export async function resolveOAuthTargetApp(
  db: Knex,
  applications: OAuthApplications,
  params: {
    clientId: string;
    isDynamic: boolean;
    resource?: string;
    grantId?: string;
    accountId?: string;
  },
): Promise<ApplicationRow | undefined> {
  if (!params.isDynamic) {
    return applications.row(params.clientId);
  }

  if (params.grantId) {
    const binding = await findGrantBinding(db, digest(params.grantId));
    if (
      !binding ||
      !grantBindingMatchesClient(binding, params.clientId) ||
      (params.accountId && binding.user_id !== params.accountId)
    ) {
      return undefined;
    }
    const app = await applications.row(binding.app_id);
    if (!app?.enabled || !app.allow_dynamic_clients) {
      return undefined;
    }
    if (params.resource) {
      const normalized = normalizeResourceUri(params.resource);
      if (!normalized || normalized !== app.resource_uri) {
        return undefined;
      }
    }
    return app;
  }

  if (!params.resource) {
    return undefined;
  }
  const app = await applications.rowByResourceUri(params.resource);
  if (!app?.enabled || !app.allow_dynamic_clients) {
    return undefined;
  }
  return app;
}
