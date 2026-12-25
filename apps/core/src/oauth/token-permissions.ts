import type { Knex } from "knex";
import { errors } from "oidc-provider";
import type { ApplicationRow, OAuthApplications } from "./applications.js";
import {
  findGrantBinding,
  grantBindingMatchesClient,
  type GrantBinding,
} from "./grant-bindings.js";
import { digest } from "./crypto.js";

export interface TokenPermissionContext {
  appId?: string;
  clientId?: string;
  accountId?: string;
  grantId?: string;
}

async function resolveAppRoles(
  db: Knex,
  apps: OAuthApplications,
  token: TokenPermissionContext,
): Promise<{ app: ApplicationRow; roles: string[] | undefined }> {
  const { appId, clientId, accountId, grantId } = token;
  if (!clientId || !accountId) {
    throw new errors.AccessDenied();
  }

  let binding: GrantBinding | undefined;
  let resolvedAppId = appId ?? clientId;
  if (grantId) {
    binding = await findGrantBinding(db, digest(grantId));
    if (
      !binding ||
      !grantBindingMatchesClient(binding, clientId) ||
      binding.user_id !== accountId ||
      (appId && binding.app_id !== appId)
    ) {
      throw new errors.AccessDenied();
    }
    resolvedAppId = binding.app_id;
  }

  if (!(await apps.allowed(resolvedAppId, accountId))) {
    throw new errors.AccessDenied();
  }

  const app = await apps.row(resolvedAppId);
  if (!app?.enabled) {
    throw new errors.AccessDenied();
  }

  if (!app.policy_managed) {
    return { app, roles: undefined };
  }
  if (!binding) {
    throw new errors.AccessDenied();
  }

  const currentScopes = await apps.serviceScopes(app.id, accountId);
  // A pending authorization or refresh token must never gain permissions added after consent.
  const roles = currentScopes.filter((scope) =>
    binding.service_scopes.includes(scope),
  );
  return { app, roles };
}

export async function applicationRoles(
  db: Knex,
  apps: OAuthApplications,
  token: TokenPermissionContext,
): Promise<string[] | undefined> {
  return (await resolveAppRoles(db, apps, token)).roles;
}

export async function applicationTokenPermissions(
  db: Knex,
  apps: OAuthApplications,
  token: TokenPermissionContext,
): Promise<Record<string, unknown>> {
  const { app, roles } = await resolveAppRoles(db, apps, token);
  if (roles === undefined) {
    return {};
  }
  const audience = app.audience || app.resource_uri || "";
  return {
    groups: roles,
    ...(audience ? { resource_access: { [audience]: { roles } } } : {}),
  };
}
