import { randomBytes, randomUUID } from "node:crypto";
import type { Knex } from "knex";
import { securityEvent } from "../auth/security-events.js";
import type { OAuthApplications } from "./applications.js";
import { digest } from "./crypto.js";
import {
  isRedirectUriAllowedForResource,
  normalizeResourceUri,
} from "./resource-uri.js";

interface ConsentRow {
  id: string;
  app_id: string;
  user_id: string;
  audience: string;
  scopes: string[];
  approved_at: Date;
  last_used_at: Date | null;
  service_scopes: string[];
  static_consented: boolean;
}

export interface ConsentRequest {
  scopes: string[];
  forceConsent: boolean;
}

export function consentRequest(params: {
  scope?: unknown;
  prompt?: unknown;
}): ConsentRequest {
  return {
    scopes: [
      ...new Set(
        String(params.scope ?? "")
          .split(" ")
          .filter(Boolean),
      ),
    ].sort(),
    forceConsent: String(params.prompt ?? "")
      .split(" ")
      .includes("consent"),
  };
}

function covers(
  row: ConsentRow | undefined,
  audience: string,
  request: ConsentRequest,
  serviceScopes: string[] = [],
): boolean {
  return Boolean(
    row &&
      row.static_consented &&
      !request.forceConsent &&
      row.audience === audience &&
      request.scopes.every((scope) => row.scopes.includes(scope)) &&
      serviceScopes.every((scope) => row.service_scopes.includes(scope)),
  );
}

export class OAuthConsents {
  constructor(
    private readonly db: Knex,
    private readonly apps?: OAuthApplications,
  ) {}

  async canReuse(
    appId: string,
    userId: string,
    request: ConsentRequest,
  ): Promise<boolean> {
    const app = await this.apps?.row(appId);
    if (!app || !(await this.apps?.allowed(appId, userId))) return false;
    const row = await this.db<ConsentRow>("public.asmblyr_oauth_consents")
      .where({ app_id: appId, user_id: userId })
      .first();
    const effectiveAudience = app.audience || app.resource_uri || "";
    return covers(
      row,
      effectiveAudience,
      request,
      await this.apps!.serviceScopes(appId, userId),
    );
  }

  async authorize(
    appId: string,
    userId: string,
    request: ConsentRequest,
    reuse: boolean,
    expectedServiceScopes?: string[],
    options: {
      clientId?: string;
      isDynamicClient?: boolean;
      resourceUri?: string;
      redirectUri?: string;
    } = {},
  ) {
    const isDynamic = options.isDynamicClient === true;
    const effectiveReuse = isDynamic ? false : reuse;
    const boundClientId = options.clientId ?? appId;
    return this.db.transaction(async (trx) => {
      // Same lock order as application edits and personal revocation.
      const app = await trx("public.asmblyr_oauth_apps")
        .where({ id: appId })
        .forUpdate()
        .first<{
          id: string;
          audience: string;
          resource_uri: string | null;
          allow_dynamic_clients: boolean;
          dynamic_redirect_schemes: string[];
          policy_managed: boolean;
          allow_refresh_tokens: boolean;
          refresh_token_ttl: number;
        }>("id", "audience", "resource_uri", "allow_dynamic_clients", "dynamic_redirect_schemes", "policy_managed", "allow_refresh_tokens", "refresh_token_ttl");
      if (!app || !(await this.apps?.allowed(appId, userId, trx))) {
        throw Object.assign(new Error("Application access denied"), {
          statusCode: 403,
        });
      }
      if (isDynamic) {
        const normalizedResource = options.resourceUri
          ? normalizeResourceUri(options.resourceUri)
          : null;
        if (
          !app.allow_dynamic_clients ||
          !normalizedResource ||
          normalizedResource !== app.resource_uri
        ) {
          throw Object.assign(new Error("Application unavailable"), {
            statusCode: 403,
          });
        }
        if (
          !options.redirectUri ||
          !isRedirectUriAllowedForResource(
            options.redirectUri,
            app.dynamic_redirect_schemes ?? [],
          )
        ) {
          throw Object.assign(
            new Error("Redirect URI is not allowed for this resource"),
            { statusCode: 400 },
          );
        }
      }
      const effectiveAudience = app.audience || app.resource_uri || "";
      const allowedPolicyScopes = [
        "openid",
        "profile",
        "email",
        "groups",
        ...(app.allow_refresh_tokens ? ["offline_access"] : []),
      ];
      if (
        app.policy_managed &&
        request.scopes.some((scope) => !allowedPolicyScopes.includes(scope))
      ) {
        throw Object.assign(
          new Error("Policy-managed applications request profile scopes only"),
          { statusCode: 400 },
        );
      }
      const serviceScopes = await this.apps!.serviceScopes(appId, userId, trx);
      if (
        app.policy_managed &&
        !effectiveReuse &&
        (expectedServiceScopes === undefined ||
          JSON.stringify([...new Set(expectedServiceScopes)].sort()) !==
            JSON.stringify(serviceScopes))
      ) {
        throw Object.assign(
          new Error(
            "Разрешения изменились. Откройте вход в приложение заново.",
          ),
          { statusCode: 409 },
        );
      }
      let row = await trx<ConsentRow>("public.asmblyr_oauth_consents")
        .where({ app_id: appId, user_id: userId })
        .first();
      if (isDynamic) {
        // Never pollute or auto-approve static consent on hybrid apps; create a non-reusable anchor row only when absent.
        if (!row) {
          [row] = await trx<ConsentRow>("public.asmblyr_oauth_consents")
            .insert({
              id: randomUUID(),
              app_id: appId,
              user_id: userId,
              audience: effectiveAudience,
              scopes: trx.raw("?::jsonb", [JSON.stringify([])]),
              approved_at: trx.fn.now(),
              service_scopes: trx.raw("?::jsonb", [JSON.stringify([])]),
              static_consented: false,
            })
            .returning("*");
        }
        await securityEvent(trx, userId, "oauth.consent_granted", appId, {
          scopes: request.scopes,
          clientId: boundClientId,
        });
      } else {
        if (
          effectiveReuse &&
          !covers(row, effectiveAudience, request, serviceScopes)
        ) {
          throw Object.assign(
            new Error("Согласие изменилось. Подтвердите доступ заново."),
            {
              statusCode: 409,
            },
          );
        }
        if (!effectiveReuse) {
          const previousScopes =
            row && row.static_consented && row.audience === effectiveAudience
              ? row.scopes
              : [];
          const scopes = [
            ...new Set([...previousScopes, ...request.scopes]),
          ].sort();
          const values = {
            id: row?.id ?? randomUUID(),
            app_id: appId,
            user_id: userId,
            audience: effectiveAudience,
            scopes: trx.raw("?::jsonb", [JSON.stringify(scopes)]),
            approved_at: trx.fn.now(),
            service_scopes: trx.raw("?::jsonb", [
              JSON.stringify(serviceScopes),
            ]),
            static_consented: true,
          };
          [row] = await trx<ConsentRow>("public.asmblyr_oauth_consents")
            .insert(values)
            .onConflict(["app_id", "user_id"])
            .merge(values)
            .returning("*");
          await securityEvent(trx, userId, "oauth.consent_granted", appId, {
            scopes: request.scopes,
          });
        }
      }
      const grantId = randomBytes(32).toString("base64url");
      const grantTtlSeconds = app.allow_refresh_tokens
        ? app.refresh_token_ttl
        : 600;
      await trx("public.asmblyr_oauth_grants").insert({
        grant_hash: digest(grantId),
        consent_id: row!.id,
        client_id: boundClientId,
        expires_at: new Date(Date.now() + grantTtlSeconds * 1000),
        service_scopes: JSON.stringify(serviceScopes),
      });
      return { grantId, audience: effectiveAudience, grantTtlSeconds };
    });
  }

  async list(userId: string) {
    const rows = await this.db<ConsentRow>(
      "public.asmblyr_oauth_consents as consent",
    )
      .join("public.asmblyr_oauth_apps as app", "app.id", "consent.app_id")
      .where("consent.user_id", userId)
      .orderBy("consent.approved_at", "desc")
      .select<
        (ConsentRow & { name: string; description: string; enabled: boolean })[]
      >("consent.*", "app.name", "app.description", "app.enabled");
    return rows.map((row) => ({
      id: row.app_id,
      name: row.name,
      description: row.description,
      enabled: row.enabled,
      audience: row.audience,
      scopes: row.scopes,
      serviceScopes: row.service_scopes,
      approvedAt: row.approved_at,
      lastUsedAt: row.last_used_at,
    }));
  }

  async revoke(appId: string, userId: string): Promise<void> {
    await this.db.transaction(async (trx) => {
      await trx("public.asmblyr_oauth_apps")
        .where({ id: appId })
        .forUpdate()
        .first();
      const consent = await trx<ConsentRow>("public.asmblyr_oauth_consents")
        .where({ app_id: appId, user_id: userId })
        .first();
      if (!consent) return;
      const grants = await trx("public.asmblyr_oauth_grants")
        .where({ consent_id: consent.id })
        .pluck<string[]>("grant_hash");
      await trx("public.asmblyr_oauth_consents")
        .where({ id: consent.id })
        .delete();
      if (grants.length) {
        await trx("public.asmblyr_oauth_state")
          .whereIn("grant_hash", grants)
          .orWhere((query) =>
            query.where({ model: "Grant" }).whereIn("id_hash", grants),
          )
          .delete();
      }
      await securityEvent(trx, userId, "oauth.consent_revoked", appId);
    });
  }
}
