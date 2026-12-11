import type { Knex } from "knex";
import { errors } from "oidc-provider";
import type { OAuthApplications } from "./applications.js";
import { findGrantBinding } from "./grant-bindings.js";
import { digest } from "./crypto.js";

export async function applicationRoles(
  db: Knex,
  apps: OAuthApplications,
  token: { clientId?: string; accountId?: string; grantId?: string },
): Promise<string[] | undefined> {
  const { clientId, accountId, grantId } = token;
  if (!clientId || !accountId || !(await apps.allowed(clientId, accountId))) {
    throw new errors.AccessDenied();
  }
  const app = await apps.row(clientId);
  if (!app?.policy_managed) {
    return undefined;
  }
  const binding = grantId
    ? await findGrantBinding(db, digest(grantId))
    : undefined;
  if (
    !binding ||
    binding.app_id !== clientId ||
    binding.user_id !== accountId
  ) {
    throw new errors.AccessDenied();
  }
  const currentScopes = await apps.serviceScopes(clientId, accountId);
  // A pending authorization or refresh token must never gain permissions added after consent.
  return currentScopes.filter((scope) =>
    binding.service_scopes.includes(scope),
  );
}

export async function applicationTokenPermissions(
  db: Knex,
  apps: OAuthApplications,
  token: { clientId?: string; accountId?: string; grantId?: string },
): Promise<Record<string, unknown>> {
  const roles = await applicationRoles(db, apps, token);
  if (roles === undefined || !token.clientId) {
    return {};
  }
  const app = await apps.row(token.clientId);
  if (!app?.audience) {
    return {};
  }
  return { resource_access: { [app.audience]: { roles } } };
}
