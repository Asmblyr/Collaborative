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

async function resolvePermissionTarget(
  db: Knex,
  apps: OAuthApplications,
  token: TokenPermissionContext,
): Promise<{ app: ApplicationRow; binding?: GrantBinding }> {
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

  return { app, binding };
}

export async function applicationRoles(
  db: Knex,
  apps: OAuthApplications,
  token: TokenPermissionContext,
): Promise<string[] | undefined> {
  const { app, binding } = await resolvePermissionTarget(db, apps, token);
  if (!app.policy_managed) {
    return undefined;
  }
  if (!binding) {
    throw new errors.AccessDenied();
  }
  const currentScopes = await apps.serviceScopes(app.id, token.accountId!);
  // A pending authorization or refresh token must never gain permissions added after consent.
  return currentScopes.filter((scope) =>
    binding.service_scopes.includes(scope),
  );
}

export async function applicationTokenPermissions(
  db: Knex,
  apps: OAuthApplications,
  token: TokenPermissionContext,
): Promise<Record<string, unknown>> {
  const { app, binding } = await resolvePermissionTarget(db, apps, token);
  if (!app.policy_managed) {
    return {};
  }
  if (!binding) {
    throw new errors.AccessDenied();
  }
  const currentScopes = await apps.serviceScopes(app.id, token.accountId!);
  const roles = currentScopes.filter((scope) =>
    binding.service_scopes.includes(scope),
  );
  const audience = app.audience || app.resource_uri || "";
  return {
    groups: roles,
    ...(audience ? { resource_access: { [audience]: { roles } } } : {}),
  };
}
