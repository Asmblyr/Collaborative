import type { Knex } from "knex";
import { errors, type AdapterPayload } from "oidc-provider";
import { digest } from "./crypto.js";

export interface GrantBinding {
  consent_id: string;
  app_id: string;
  user_id: string;
  client_id: string | null;
  service_scopes: string[];
}

export function grantBindingMatchesClient(
  binding: Pick<GrantBinding, "app_id" | "client_id">,
  clientId: unknown,
): boolean {
  if (typeof clientId !== "string" || !clientId) {
    return false;
  }
  if (binding.client_id !== null) {
    return binding.client_id === clientId;
  }
  return binding.app_id === clientId;
}

export function boundGrantHash(
  model: string,
  idHash: string,
  payload: AdapterPayload,
): string | null {
  if (model === "Grant") return idHash;
  // Interaction can refer to an old provider session, before the current Asmblyr user is known.
  if (!["AuthorizationCode", "AccessToken", "RefreshToken"].includes(model))
    return null;
  return payload.grantId ? digest(payload.grantId) : null;
}

export async function findGrantBinding(
  db: Knex,
  hash: string,
): Promise<GrantBinding | undefined> {
  return db("public.asmblyr_oauth_grants as grant")
    .join(
      "public.asmblyr_oauth_consents as consent",
      "consent.id",
      "grant.consent_id",
    )
    .where("grant.grant_hash", hash)
    .where("grant.expires_at", ">", db.fn.now())
    .first<GrantBinding>(
      "grant.consent_id",
      "consent.app_id",
      "consent.user_id",
      "grant.client_id",
      "grant.service_scopes",
    );
}

export async function requireGrantBinding(
  db: Knex,
  hash: string,
  payload: AdapterPayload,
): Promise<GrantBinding> {
  const initial = await findGrantBinding(db, hash);
  if (!initial) {
    throw new errors.InvalidGrant("Application consent was revoked or expired");
  }
  // Serializes state writes with revoke/edit on the target app, preventing late writes from restoring revoked grants.
  await db("public.asmblyr_oauth_apps")
    .where({ id: initial.app_id })
    .forShare()
    .first();
  const binding = await findGrantBinding(db, hash);
  if (
    !binding ||
    !grantBindingMatchesClient(binding, payload.clientId) ||
    binding.user_id !== payload.accountId
  ) {
    throw new errors.InvalidGrant("Application consent was revoked or expired");
  }
  return binding;
}
