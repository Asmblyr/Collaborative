import { randomBytes, randomUUID } from "node:crypto";
import type { Knex } from "knex";
import type { ClientMetadata } from "oidc-provider";
import { securityEvent } from "../auth/security-events.js";
import { AuthInputError } from "../auth/validation.js";
import { DEFAULT_REFRESH_TOKEN_TTL, type ApplicationInput } from "./input.js";
import type { OAuthCipher } from "./crypto.js";
import { matchesEmailDomain, type ApplicationAccessMode } from "./access.js";
import { effectiveApplicationGrant } from "./policy-access.js";
import { normalizeResourceUri } from "./resource-uri.js";

export interface ApplicationRow {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  access_mode: ApplicationAccessMode;
  email_domains: string[];
  client_type: "public" | "confidential";
  redirect_uris: string[];
  audience: string;
  scopes: string[];
  policy_managed: boolean;
  scope_labels: Record<string, string>;
  allow_refresh_tokens: boolean;
  refresh_token_ttl: number;
  require_pkce: boolean;
  resource_uri: string | null;
  allow_dynamic_clients: boolean;
  dynamic_redirect_schemes: string[];
  secret: string | null;
  created_at: Date;
}

function sameStringSet(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) {
    return false;
  }
  const sortedA = [...a].sort();
  const sortedB = [...b].sort();
  return sortedA.every((value, index) => value === sortedB[index]);
}

export class OAuthApplications {
  constructor(
    private readonly db: Knex,
    private readonly cipher: OAuthCipher,
  ) {}

  async row(
    id: string,
    database: Knex = this.db,
  ): Promise<ApplicationRow | undefined> {
    if (!/^[a-f0-9-]{36}$/i.test(id)) {
      return undefined;
    }
    return database<ApplicationRow>("public.asmblyr_oauth_apps")
      .where({ id })
      .first();
  }

  async rowByResourceUri(
    uri: string,
    database: Knex = this.db,
  ): Promise<ApplicationRow | undefined> {
    const normalized = normalizeResourceUri(uri);
    if (!normalized) {
      return undefined;
    }
    return database<ApplicationRow>("public.asmblyr_oauth_apps")
      .where({ resource_uri: normalized })
      .first();
  }

  async list() {
    const rows = await this.db<ApplicationRow>(
      "public.asmblyr_oauth_apps",
    ).orderBy("created_at", "desc");
    const memberships = await this.db("public.asmblyr_oauth_app_users").select<
      { app_id: string; user_id: string }[]
    >("app_id", "user_id");
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      description: row.description,
      enabled: row.enabled,
      accessMode: row.access_mode,
      emailDomains: row.email_domains,
      clientType: row.client_type,
      redirectUris: row.redirect_uris,
      audience: row.audience,
      scopes: row.scopes,
      policyManaged: row.policy_managed,
      scopeLabels: row.scope_labels,
      allowRefreshTokens: row.allow_refresh_tokens,
      refreshTokenTtl: row.refresh_token_ttl,
      requirePkce: row.require_pkce,
      resourceUri: row.resource_uri ?? "",
      allowDynamicClients: row.allow_dynamic_clients,
      dynamicRedirectSchemes: row.dynamic_redirect_schemes ?? [],
      createdAt: row.created_at,
      userIds: memberships
        .filter((membership) => membership.app_id === row.id)
        .map((membership) => membership.user_id),
    }));
  }

  async allowed(
    clientId: string,
    userId: string,
    database: Knex = this.db,
  ): Promise<boolean> {
    const result = await database("public.asmblyr_oauth_apps as app")
      .join("public.asmblyr_users as usr", (join) =>
        join.onVal("usr.id", userId),
      )
      .leftJoin("public.asmblyr_oauth_app_users as membership", (join) => {
        join
          .on("membership.app_id", "app.id")
          .andOn("membership.user_id", "usr.id");
      })
      .where({
        "app.id": clientId,
        "app.enabled": true,
        "usr.id": userId,
        "usr.status": "active",
      })
      .first<{
        access_mode: ApplicationAccessMode;
        email_domains: string[];
        email: string;
        selected_user: string | null;
        policy_managed: boolean;
      }>(
        "app.access_mode",
        "app.email_domains",
        "usr.email",
        "membership.user_id as selected_user",
        "app.policy_managed",
      );
    if (!result) return false;
    if (result.policy_managed) {
      return (await effectiveApplicationGrant(database, clientId, userId))
        .allowed;
    }
    if (result.access_mode === "all") return true;
    if (result.access_mode === "selected") return result.selected_user !== null;
    if (result.access_mode === "domains") {
      return (
        result.selected_user !== null ||
        matchesEmailDomain(result.email, result.email_domains)
      );
    }
    return false;
  }

  async serviceScopes(
    clientId: string,
    userId: string,
    database: Knex = this.db,
  ): Promise<string[]> {
    const app = await database<ApplicationRow>("public.asmblyr_oauth_apps")
      .where({ id: clientId })
      .first();
    if (
      !app?.policy_managed ||
      !app.enabled ||
      !(await this.allowed(clientId, userId, database))
    ) {
      return [];
    }
    const grant = await effectiveApplicationGrant(database, clientId, userId);
    return grant.scopes.filter((scope) => app.scopes.includes(scope));
  }

  async client(id: string): Promise<ClientMetadata | undefined> {
    const row = await this.row(id);
    if (!row?.enabled || !row.redirect_uris.length) {
      return undefined;
    }
    const oidcScopes = [
      "openid",
      "profile",
      "email",
      ...(row.policy_managed ? ["groups"] : []),
      ...(row.allow_refresh_tokens ? ["offline_access"] : []),
    ];
    return {
      client_id: row.id,
      client_name: row.name,
      redirect_uris: row.redirect_uris,
      client_secret: row.secret
        ? this.cipher.open<string>(row.secret, `client:${id}`)
        : undefined,
      token_endpoint_auth_method:
        row.client_type === "public" ? "none" : "client_secret_basic",
      grant_types: row.allow_refresh_tokens
        ? ["authorization_code", "refresh_token"]
        : ["authorization_code"],
      response_types: ["code"],
      scope: oidcScopes.join(" "),
      id_token_signed_response_alg: "RS256",
      require_pkce: row.client_type === "public" ? true : row.require_pkce,
      refresh_token_ttl: row.refresh_token_ttl,
    };
  }

  async save(id: string | null, input: ApplicationInput, actorId: string) {
    const clientId = id ?? randomUUID();
    let clientSecret: string | undefined;
    try {
      await this.db.transaction(async (trx) => {
        const previous = id
          ? await trx<ApplicationRow>("public.asmblyr_oauth_apps")
              .where({ id })
              .forUpdate()
              .first()
          : undefined;
        if (id && !previous) {
          throw Object.assign(new Error("Application not found"), {
            statusCode: 404,
          });
        }
        if (previous && previous.client_type !== input.clientType) {
          throw new AuthInputError("Client type cannot be changed");
        }
        const users = await trx("public.asmblyr_users")
          .whereIn("id", input.userIds)
          .select("id");
        if (users.length !== input.userIds.length) {
          throw new AuthInputError("Unknown user");
        }

        const resourceUri =
          input.resourceUri !== undefined
            ? input.resourceUri
            : (previous?.resource_uri ?? "");
        const allowDynamicClients =
          input.allowDynamicClients ?? previous?.allow_dynamic_clients ?? false;
        const dynamicRedirectSchemes =
          input.dynamicRedirectSchemes ??
          previous?.dynamic_redirect_schemes ??
          [];
        const audience = input.audience || resourceUri;

        if (allowDynamicClients && !resourceUri) {
          throw new AuthInputError("Dynamic clients require a resource URI");
        }
        if (!allowDynamicClients && !input.redirectUris.length) {
          throw new AuthInputError("At least one redirect URI is required");
        }
        if (!allowDynamicClients && dynamicRedirectSchemes.length) {
          throw new AuthInputError(
            "Dynamic redirect schemes require dynamic clients to be enabled",
          );
        }
        if (
          previous &&
          previous.client_type === "confidential" &&
          !input.redirectUris.length
        ) {
          throw new AuthInputError(
            "Confidential applications require at least one redirect URI",
          );
        }
        if (resourceUri) {
          const conflict = await trx("public.asmblyr_oauth_apps")
            .where({ resource_uri: resourceUri })
            .whereNot({ id: clientId })
            .first("id");
          if (conflict) {
            throw new AuthInputError(
              "Resource URI is already registered for another application",
            );
          }
        }

        const effectiveClientType: "public" | "confidential" =
          !id && allowDynamicClients && !input.redirectUris.length
            ? "public"
            : input.clientType;
        if (!id && effectiveClientType === "confidential") {
          clientSecret = randomBytes(32).toString("base64url");
        }

        const policyManaged =
          input.policyManaged ?? previous?.policy_managed ?? false;
        if (input.scopes.length && !audience && !policyManaged) {
          throw new AuthInputError("Service scopes require an audience");
        }
        const allowRefreshTokens =
          input.allowRefreshTokens ?? previous?.allow_refresh_tokens ?? false;
        const refreshTokenTtl =
          input.refreshTokenTtl ??
          previous?.refresh_token_ttl ??
          DEFAULT_REFRESH_TOKEN_TTL;
        const requirePkce =
          effectiveClientType === "public"
            ? true
            : (input.requirePkce ?? previous?.require_pkce ?? true);
        if (effectiveClientType === "public" && !requirePkce) {
          throw new AuthInputError("Public applications require PKCE");
        }

        const values = {
          name: input.name,
          description: input.description,
          enabled: input.enabled,
          access_mode: input.accessMode,
          email_domains: JSON.stringify(input.emailDomains),
          client_type: effectiveClientType,
          redirect_uris: JSON.stringify(input.redirectUris),
          audience,
          scopes: JSON.stringify(input.scopes),
          policy_managed: policyManaged,
          scope_labels: JSON.stringify(
            input.scopeLabels ??
              Object.fromEntries(
                Object.entries(previous?.scope_labels ?? {}).filter(([scope]) =>
                  input.scopes.includes(scope),
                ),
              ),
          ),
          allow_refresh_tokens: allowRefreshTokens,
          refresh_token_ttl: refreshTokenTtl,
          require_pkce: requirePkce,
          resource_uri: resourceUri || null,
          allow_dynamic_clients: allowDynamicClients,
          dynamic_redirect_schemes: JSON.stringify(dynamicRedirectSchemes),
          updated_at: trx.fn.now(),
        };

        if (id) {
          await trx("public.asmblyr_oauth_apps").where({ id }).update(values);
          // Removing a catalog permission must not resurrect old policy grants if it is added again.
          const grants = await trx("public.asmblyr_policy_oauth_apps")
            .where({ app_id: id })
            .select("policy_id", "scopes");
          for (const grant of grants) {
            await trx("public.asmblyr_policy_oauth_apps")
              .where({ app_id: id, policy_id: grant.policy_id })
              .update({
                scopes: JSON.stringify(
                  (grant.scopes as string[]).filter((scope) =>
                    input.scopes.includes(scope),
                  ),
                ),
              });
          }
          // Clear grant-backed state before deleting consents so ON DELETE CASCADE does not hide grant hashes.
          await this.clearState(trx, id);
          const recipientChanged =
            previous!.audience !== values.audience ||
            (previous!.resource_uri ?? null) !== values.resource_uri ||
            previous!.allow_dynamic_clients !== values.allow_dynamic_clients ||
            !sameStringSet(
              previous!.dynamic_redirect_schemes ?? [],
              dynamicRedirectSchemes,
            ) ||
            previous!.policy_managed !== values.policy_managed ||
            (!previous!.allow_refresh_tokens && values.allow_refresh_tokens) ||
            input.redirectUris.some(
              (uri) => !previous!.redirect_uris.includes(uri),
            );
          if (recipientChanged) {
            await trx("public.asmblyr_oauth_consents")
              .where({ app_id: id })
              .delete();
          }
          await trx("public.asmblyr_oauth_app_users")
            .where({ app_id: id })
            .delete();
        } else {
          await trx("public.asmblyr_oauth_apps").insert({
            ...values,
            id: clientId,
            secret: clientSecret
              ? this.cipher.seal(clientSecret, `client:${clientId}`)
              : null,
          });
        }
        if (input.userIds.length) {
          await trx("public.asmblyr_oauth_app_users").insert(
            input.userIds.map((userId) => ({
              app_id: clientId,
              user_id: userId,
            })),
          );
        }
        await securityEvent(
          trx,
          actorId,
          id ? "oauth.application_updated" : "oauth.application_created",
          clientId,
        );
      });
    } catch (error) {
      if (
        error &&
        typeof error === "object" &&
        "code" in error &&
        error.code === "23505" &&
        "constraint" in error &&
        error.constraint === "asmblyr_oauth_apps_resource_uri_unique"
      ) {
        throw new AuthInputError(
          "Resource URI is already registered for another application",
        );
      }
      throw error;
    }
    return {
      application: (await this.list()).find((app) => app.id === clientId)!,
      clientSecret,
    };
  }

  async rotateSecret(id: string, actorId: string): Promise<string> {
    const secret = randomBytes(32).toString("base64url");
    await this.db.transaction(async (trx) => {
      const updated = await trx("public.asmblyr_oauth_apps")
        .where({ id, client_type: "confidential" })
        .update({
          secret: this.cipher.seal(secret, `client:${id}`),
          updated_at: trx.fn.now(),
        });
      if (!updated) {
        throw new AuthInputError("Confidential application not found");
      }
      await this.clearState(trx, id);
      await securityEvent(trx, actorId, "oauth.secret_rotated", id);
    });
    return secret;
  }

  private async clearState(
    trx: Knex.Transaction,
    appId: string,
  ): Promise<void> {
    const consentIds = trx("public.asmblyr_oauth_consents")
      .where({ app_id: appId })
      .select("id");
    const grants = await trx("public.asmblyr_oauth_grants")
      .whereIn("consent_id", consentIds)
      .pluck<string[]>("grant_hash");
    await trx("public.asmblyr_oauth_grants")
      .whereIn("consent_id", consentIds)
      .delete();
    await trx("public.asmblyr_oauth_state")
      .where((query) => {
        query.where({ client_id: appId });
        if (grants.length) {
          query
            .orWhereIn("grant_hash", grants)
            .orWhere((grantQuery) =>
              grantQuery.where({ model: "Grant" }).whereIn("id_hash", grants),
            );
        }
      })
      .delete();
  }
}
