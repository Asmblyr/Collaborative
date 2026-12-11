import type { Knex } from "knex";
import { Provider, errors, interactionPolicy } from "oidc-provider";
import type { OAuthConfig } from "./config.js";
import { OAuthCipher } from "./crypto.js";
import { OAuthApplications } from "./applications.js";
import { oauthAdapter } from "./adapter.js";
import { DEFAULT_REFRESH_TOKEN_TTL } from "./input.js";
import {
  applicationRoles,
  applicationTokenPermissions,
} from "./token-permissions.js";

export function createOAuthProvider(db: Knex, config: OAuthConfig) {
  const applications = new OAuthApplications(
    db,
    new OAuthCipher(config.storageKey),
  );
  const policy = interactionPolicy.base();
  policy
    .get("login")!
    .checks.add(
      new interactionPolicy.Check(
        "asmblyr_session",
        "Sign in with your current Asmblyr account",
        "login_required",
        (ctx) => !ctx.oidc.result?.login,
      ),
    );
  const provider = new Provider(config.issuer, {
    adapter: oauthAdapter(db, new OAuthCipher(config.storageKey), applications),
    jwks: config.jwks,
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
      properties: ["require_pkce", "refresh_token_ttl"],
    },
    pkce: {
      required: (_ctx, client) =>
        client.clientAuthMethod === "none" || client.require_pkce !== false,
    },
    rotateRefreshToken: true,
    issueRefreshToken: async (_ctx, client) =>
      client.grantTypeAllowed("refresh_token"),
    expiresWithSession: async (ctx, source) =>
      !ctx.oidc.client?.grantTypeAllowed("refresh_token") &&
      !source.scopes.has("offline_access"),
    clientBasedCORS: () => false,
    features: {
      devInteractions: { enabled: false },
      revocation: { enabled: true },
      resourceIndicators: {
        enabled: true,
        defaultResource: async (ctx, client) => {
          const app = await applications.row(client.clientId);
          if (!app?.audience) return undefined;
          if (
            ctx.oidc.params?.audience &&
            ctx.oidc.params.audience !== app.audience
          )
            throw new errors.InvalidTarget();
          return `urn:asmblyr:application:${app.id}`;
        },
        useGrantedResource: () => true,
        getResourceServerInfo: async (ctx, resource, client) => {
          const app = await applications.row(client.clientId);
          if (
            !app?.enabled ||
            !app.audience ||
            resource !== `urn:asmblyr:application:${app.id}`
          )
            throw new errors.InvalidTarget();
          const scopes = [
            "openid",
            "profile",
            "email",
            ...(app.policy_managed ? ["groups"] : app.scopes),
            ...(app.allow_refresh_tokens ? ["offline_access"] : []),
          ];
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
            audience: app.audience,
            accessTokenTTL: 300,
            accessTokenFormat: "jwt",
            jwt: { sign: { alg: "RS256" } },
          };
        },
      },
    },
    extraParams: ["audience"],
    extraTokenClaims: async (ctx, token) => {
      if (
        !("accountId" in token) ||
        !token.accountId ||
        !token.clientId ||
        !(await applications.allowed(token.clientId, token.accountId))
      )
        throw new errors.AccessDenied();
      const account = ctx.oidc.account;
      const profile = account
        ? await account.claims("access_token", "openid profile email", {}, [])
        : {};
      const permissions = await applicationTokenPermissions(
        db,
        applications,
        token,
      );
      return { ...profile, ...permissions };
    },
    interactions: {
      policy,
      url: (_ctx, interaction) =>
        `${config.issuer}/interaction/${interaction.uid}`,
    },
    findAccount: async (ctx, id, token) => {
      const clientId = ctx.oidc.client?.clientId;
      if (!clientId || !(await applications.allowed(clientId, id)))
        return undefined;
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
      if (!user) return undefined;
      const name =
        user.display_name ||
        [user.first_name, user.last_name].filter(Boolean).join(" ") ||
        user.email;
      const grantId =
        (token && "grantId" in token ? token.grantId : undefined) ??
        ctx.oidc.entities.Grant?.jti;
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
  return { provider, applications };
}
