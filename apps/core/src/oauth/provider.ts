import type { Knex } from "knex";
import { Provider, errors, interactionPolicy } from "oidc-provider";
import type { OAuthConfig } from "./config.js";
import { OAuthCipher } from "./crypto.js";
import { OAuthApplications, type ApplicationRow } from "./applications.js";
import { OAuthDynamicClients } from "./dynamic-clients.js";
import { oauthAdapter } from "./adapter.js";
import { DEFAULT_REFRESH_TOKEN_TTL } from "./input.js";
import {
  isRedirectUriAllowedForResource,
  normalizeResourceUri,
} from "./resource-uri.js";
import {
  allowedResourceScopes,
  extractResourceIdentifier,
  resolveOAuthTargetApp,
} from "./target-app.js";
import {
  applicationRoles,
  applicationTokenPermissions,
} from "./token-permissions.js";

export function createOAuthProvider(db: Knex, config: OAuthConfig) {
  const cipher = new OAuthCipher(config.storageKey);
  const applications = new OAuthApplications(db, cipher);
  const dynamicClients = new OAuthDynamicClients(db, config.cimd);
  const resolveTargetApp = (
    params: Parameters<typeof resolveOAuthTargetApp>[2],
  ) => resolveOAuthTargetApp(db, applications, params);

  const policy = interactionPolicy.base();
  policy
    .get("login")!
    .checks.add(
      new interactionPolicy.Check(
        "asmblyr_session",
        "Sign in with your current Quorum account",
        "login_required",
        (ctx) => !ctx.oidc.result?.login,
      ),
    );
  const provider = new Provider(config.issuer, {
    adapter: oauthAdapter(db, cipher, applications, dynamicClients),
    jwks: config.jwks,
    discovery: {
      registration_endpoint: `${config.issuer}/register`,
      client_id_metadata_document_supported: true,
    },
    cookies: {
      keys: config.cookieKeys,
      names: {
        session: "asmblyr_oidc_session",
        interaction: "asmblyr_oidc_interaction",
        resume: "asmblyr_oidc_resume",
      },
      short: { httpOnly: true, sameSite: "lax", path: "/oauth" },
      long: { httpOnly: true, sameSite: "lax" },
    },
    conformIdTokenClaims: false,
    claims: {
      openid: ["sub", "groups"],
      email: ["email"],
      profile: ["name", "picture"],
      groups: ["groups"],
    },
    scopes: ["openid", "profile", "email", "groups", "offline_access"],
    responseTypes: ["code"],
    clientAuthMethods: ["none", "client_secret_basic", "client_secret_post"],
    extraClientMetadata: {
      properties: ["require_pkce", "refresh_token_ttl", "asmblyr_dynamic"],
    },
    pkce: {
      required: (_ctx, client) =>
        client.clientAuthMethod === "none" || client.require_pkce !== false,
    },
    rotateRefreshToken: true,
    issueRefreshToken: async (ctx, client, code) => {
      if (!client.grantTypeAllowed("refresh_token")) {
        return false;
      }
      if (client.asmblyr_dynamic !== true) {
        return true;
      }
      const paramResource =
        typeof ctx.oidc.params?.resource === "string"
          ? ctx.oidc.params.resource
          : undefined;
      const targetApp = await resolveTargetApp({
        clientId: client.clientId,
        isDynamic: true,
        resource: extractResourceIdentifier(code) ?? paramResource,
        grantId: code?.grantId,
        accountId: code?.accountId,
      });
      return Boolean(
        targetApp?.enabled &&
          targetApp.allow_dynamic_clients &&
          targetApp.allow_refresh_tokens,
      );
    },
    expiresWithSession: async (ctx, source) => {
      const client = ctx.oidc.client;
      if (client?.asmblyr_dynamic === true) {
        const paramResource =
          typeof ctx.oidc.params?.resource === "string"
            ? ctx.oidc.params.resource
            : undefined;
        const targetApp = await resolveTargetApp({
          clientId: client.clientId,
          isDynamic: true,
          resource: extractResourceIdentifier(source) ?? paramResource,
          grantId: "grantId" in source ? source.grantId : undefined,
          accountId: "accountId" in source ? source.accountId : undefined,
        });
        return (
          !targetApp?.allow_refresh_tokens &&
          !source.scopes.has("offline_access")
        );
      }
      return (
        !client?.grantTypeAllowed("refresh_token") &&
        !source.scopes.has("offline_access")
      );
    },
    clientBasedCORS: () => false,
    features: {
      devInteractions: { enabled: false },
      revocation: { enabled: true },
      resourceIndicators: {
        enabled: true,
        defaultResource: async (ctx, client, oneOf) => {
          if (Array.isArray(oneOf) && oneOf.length > 1) {
            throw new errors.InvalidTarget(
              "Only a single resource indicator is supported",
            );
          }
          if (client.asmblyr_dynamic === true) {
            throw new errors.InvalidTarget("resource parameter is required");
          }
          const app = await applications.row(client.clientId);
          const effectiveAudience = app?.audience || app?.resource_uri || "";
          if (!app || !effectiveAudience) {
            return undefined;
          }
          if (
            ctx.oidc.params?.audience &&
            ctx.oidc.params.audience !== effectiveAudience
          ) {
            throw new errors.InvalidTarget();
          }
          return `urn:asmblyr:application:${app.id}`;
        },
        useGrantedResource: () => true,
        getResourceServerInfo: async (ctx, resource, client) => {
          if (Array.isArray(ctx.oidc.params?.resource)) {
            throw new errors.InvalidTarget(
              "Only a single resource indicator is supported",
            );
          }

          let app: ApplicationRow | undefined;
          if (client.asmblyr_dynamic === true) {
            const normalized = normalizeResourceUri(resource);
            if (!normalized) {
              throw new errors.InvalidTarget();
            }
            const candidate = await applications.rowByResourceUri(normalized);
            if (!candidate?.enabled || !candidate.allow_dynamic_clients) {
              throw new errors.InvalidTarget();
            }
            const redirectUri =
              typeof ctx.oidc.params?.redirect_uri === "string"
                ? ctx.oidc.params.redirect_uri
                : undefined;
            if (
              redirectUri &&
              !isRedirectUriAllowedForResource(
                redirectUri,
                candidate.dynamic_redirect_schemes ?? [],
              )
            ) {
              throw new errors.InvalidRedirectUri(
                "Redirect URI scheme is not allowed for this resource",
              );
            }
            if (
              ctx.oidc.route === "authorization" &&
              ctx.oidc.params &&
              !ctx.oidc.params.scope
            ) {
              ctx.oidc.params.scope = "openid";
            }
            app = candidate;
          } else {
            const candidate = await applications.row(client.clientId);
            const effectiveAudience =
              candidate?.audience || candidate?.resource_uri || "";
            const normalized = normalizeResourceUri(resource);
            const matchesResource =
              candidate &&
              (resource === `urn:asmblyr:application:${candidate.id}` ||
                (candidate.resource_uri !== null &&
                  normalized === candidate.resource_uri));
            if (!candidate?.enabled || !effectiveAudience || !matchesResource) {
              throw new errors.InvalidTarget();
            }
            app = candidate;
          }

          const scopes = allowedResourceScopes(app);
          const requested = String(ctx.oidc.params?.scope ?? "")
            .split(" ")
            .filter(Boolean);
          if (requested.some((scope) => !scopes.includes(scope))) {
            throw new errors.InvalidScope(
              "Scope is not allowed for this application",
              scopes.join(" "),
            );
          }

          return {
            scope: scopes.join(" "),
            audience: app.audience || app.resource_uri!,
            accessTokenTTL: 300,
            accessTokenFormat: "jwt",
            jwt: { sign: { alg: "RS256" } },
          };
        },
      },
    },
    extraParams: ["audience"],
    extraTokenClaims: async (ctx, token) => {
      if (!("accountId" in token) || !token.accountId || !token.clientId) {
        throw new errors.AccessDenied();
      }
      const isDynamic = ctx.oidc.client?.asmblyr_dynamic === true;
      const grantId = "grantId" in token ? token.grantId : undefined;
      if (isDynamic && !grantId) {
        throw new errors.AccessDenied();
      }
      const targetApp = await resolveTargetApp({
        clientId: token.clientId,
        isDynamic,
        resource: extractResourceIdentifier(token),
        grantId,
        accountId: token.accountId,
      });
      if (
        !targetApp?.enabled ||
        !(await applications.allowed(targetApp.id, token.accountId))
      ) {
        throw new errors.AccessDenied();
      }
      const account = ctx.oidc.account;
      const profile = account
        ? await account.claims("access_token", "openid profile email", {}, [])
        : {};
      const permissions = await applicationTokenPermissions(db, applications, {
        appId: targetApp.id,
        clientId: token.clientId,
        accountId: token.accountId,
        grantId,
      });
      return { ...profile, ...permissions };
    },
    interactions: {
      policy,
      url: (_ctx, interaction) =>
        `${config.issuer}/interaction/${interaction.uid}`,
    },
    findAccount: async (ctx, id, token) => {
      const client = ctx.oidc.client;
      const clientId = client?.clientId;
      if (!clientId) {
        return undefined;
      }
      const isDynamic = client.asmblyr_dynamic === true;
      const grantId =
        (token && "grantId" in token ? token.grantId : undefined) ??
        ctx.oidc.entities.Grant?.jti;
      const paramResource =
        typeof ctx.oidc.params?.resource === "string"
          ? ctx.oidc.params.resource
          : undefined;
      const targetApp = await resolveTargetApp({
        clientId,
        isDynamic,
        resource: extractResourceIdentifier(token) ?? paramResource,
        grantId,
        accountId: id,
      });
      if (
        !targetApp?.enabled ||
        !(await applications.allowed(targetApp.id, id))
      ) {
        return undefined;
      }
      const user = await db("public.asmblyr_users")
        .where({ id, status: "active" })
        .first(
          "id",
          "email",
          "display_name",
          "first_name",
          "last_name",
          "picture_url",
        );
      if (!user) {
        return undefined;
      }
      const name =
        user.display_name ||
        [user.first_name, user.last_name].filter(Boolean).join(" ") ||
        user.email;
      return {
        accountId: user.id,
        claims: async (use) => {
          const base = {
            sub: user.id,
            email: user.email,
            name,
            ...(user.picture_url ? { picture: user.picture_url } : {}),
          };
          if (use !== "id_token" && use !== "userinfo") {
            return base;
          }
          const roles = await applicationRoles(db, applications, {
            appId: targetApp.id,
            clientId,
            accountId: user.id,
            grantId,
          });
          if (roles === undefined) {
            return base;
          }
          return { ...base, groups: roles };
        },
      };
    },
    ttl: {
      AccessToken: 300,
      AuthorizationCode: 60,
      IdToken: 300,
      Interaction: 600,
      Session: 600,
      Grant: (ctx, grant) => {
        if (typeof grant.exp === "number") {
          return Math.max(1, grant.exp - Math.floor(Date.now() / 1000));
        }
        const client = ctx?.oidc?.client;
        if (
          client?.grantTypeAllowed("refresh_token") &&
          typeof client.refresh_token_ttl === "number"
        ) {
          return client.refresh_token_ttl;
        }
        return 600;
      },
      RefreshToken: (ctx, _token, client) => {
        const configured =
          typeof client.refresh_token_ttl === "number"
            ? client.refresh_token_ttl
            : DEFAULT_REFRESH_TOKEN_TTL;
        const grantExp = ctx?.oidc.entities.Grant?.exp;
        if (typeof grantExp === "number") {
          const remaining = grantExp - Math.floor(Date.now() / 1000);
          return Math.max(1, Math.min(configured, remaining));
        }
        return configured;
      },
    },
    renderError: async (ctx) => {
      ctx.type = "text/html";
      ctx.body =
        '<!doctype html><html lang="ru"><meta charset="utf-8"><title>Не удалось войти</title><body><h1>Не удалось войти в приложение</h1><p>Запрос недействителен или срок входа истёк. Вернитесь в приложение и повторите вход.</p></body></html>';
    },
  });
  provider.proxy = true;
  return { provider, applications, dynamicClients };
}
