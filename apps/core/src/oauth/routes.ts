import middie from "@fastify/middie";
import type { FastifyInstance, FastifyReply } from "fastify";
import type { Knex } from "knex";
import {
  requireSettingsSection,
  requireSettingsRead,
} from "../settings/access.js";
import { credentialRateLimit } from "../auth/rate-limit.js";
import { parseId } from "../policies/validation.js";
import type { OAuthConfig } from "./config.js";
import { createOAuthProvider } from "./provider.js";
import { parseApplication } from "./input.js";
import { registerOAuthInteractions } from "./interactions.js";
import { OAuthConsents } from "./consents.js";
import { registerOAuthConsentRoutes } from "./consent-routes.js";
import { DynamicClientError } from "./resource-uri.js";
import { cimdFetchGate } from "./dynamic-clients.js";

const PUBLIC_OAUTH_CORS_PATHS = new Set([
  "/.well-known/openid-configuration",
  "/jwks",
  "/token",
  "/token/revocation",
]);

function oauthAuthorizationServerMetadata(issuer: string) {
  return {
    issuer,
    authorization_endpoint: `${issuer}/auth`,
    token_endpoint: `${issuer}/token`,
    jwks_uri: `${issuer}/jwks`,
    userinfo_endpoint: `${issuer}/me`,
    revocation_endpoint: `${issuer}/token/revocation`,
    registration_endpoint: `${issuer}/register`,
    client_id_metadata_document_supported: true,
    response_types_supported: ["code"],
    response_modes_supported: ["form_post", "fragment", "query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: [
      "none",
      "client_secret_basic",
      "client_secret_post",
    ],
    code_challenge_methods_supported: ["S256"],
    scopes_supported: [
      "openid",
      "profile",
      "email",
      "groups",
      "offline_access",
    ],
    authorization_response_iss_parameter_supported: true,
  };
}

function sendPublicCorsPreflight(
  reply: FastifyReply,
  methods: string,
  headers = "Authorization, Content-Type",
) {
  return reply
    .header("Access-Control-Allow-Origin", "*")
    .header("Access-Control-Allow-Methods", methods)
    .header("Access-Control-Allow-Headers", headers)
    .header("Cache-Control", "no-store")
    .code(204)
    .send();
}

export function registerOAuthRoutes(
  app: FastifyInstance,
  db: Knex | null,
  config?: OAuthConfig,
): void {
  app.get("/oauth-apps/status", async (request, reply) => {
    if (!db) {
      throw Object.assign(new Error("Database unavailable"), {
        statusCode: 503,
      });
    }
    await requireSettingsRead(db, request, "oauth");
    return reply.header("Cache-Control", "no-store").send({
      data: { enabled: Boolean(config), issuer: config?.issuer ?? null },
    });
  });
  if (!db) {
    return;
  }
  if (!config) {
    registerOAuthConsentRoutes(app, db, new OAuthConsents(db));
    return;
  }
  const { applications, dynamicClients, provider } = createOAuthProvider(
    db,
    config,
  );
  const consents = new OAuthConsents(db, applications);
  provider.on("server_error", (_context, error: Error) => {
    app.log.error({ errorName: error.name }, "OAuth provider failure");
  });
  const admin = {
    preHandler: [
      credentialRateLimit(90),
      async (request: Parameters<typeof requireSettingsSection>[1]) => {
        await requireSettingsSection(db, request, "oauth");
      },
    ],
  };
  const reader = {
    preHandler: [
      credentialRateLimit(90),
      (request: Parameters<typeof requireSettingsRead>[1]) =>
        requireSettingsRead(db, request, "oauth"),
    ],
  };
  app.get("/oauth-apps", reader, async (_request, reply) =>
    reply
      .header("Cache-Control", "no-store")
      .send({ data: await applications.list() }),
  );
  app.post("/oauth-apps", admin, async (request, reply) => {
    const user = await requireSettingsSection(db, request, "oauth");
    const result = await applications.save(
      null,
      parseApplication(request.body),
      user.id,
    );
    return reply
      .header("Cache-Control", "no-store")
      .code(201)
      .send({ data: result });
  });
  app.put<{ Params: { id: string } }>(
    "/oauth-apps/:id",
    admin,
    async (request, reply) => {
      const user = await requireSettingsSection(db, request, "oauth");
      const result = await applications.save(
        parseId(request.params.id),
        parseApplication(request.body, { allowDeferredPolicyAudience: true }),
        user.id,
      );
      return reply.header("Cache-Control", "no-store").send({ data: result });
    },
  );
  app.post<{ Params: { id: string } }>(
    "/oauth-apps/:id/secret",
    admin,
    async (request, reply) => {
      const user = await requireSettingsSection(db, request, "oauth");
      return reply.header("Cache-Control", "no-store").send({
        data: {
          clientSecret: await applications.rotateSecret(
            parseId(request.params.id),
            user.id,
          ),
        },
      });
    },
  );

  // RFC 8414 Authorization Server Metadata (path-inserted and path-appended) for issuer <origin>/oauth.
  const discoveryMetadata = oauthAuthorizationServerMetadata(config.issuer);
  app.get(
    "/.well-known/oauth-authorization-server/oauth",
    async (_request, reply) =>
      reply.header("Access-Control-Allow-Origin", "*").send(discoveryMetadata),
  );
  app.options(
    "/.well-known/oauth-authorization-server/oauth",
    async (_request, reply) => sendPublicCorsPreflight(reply, "GET, OPTIONS"),
  );
  app.get(
    "/oauth/.well-known/oauth-authorization-server",
    async (_request, reply) =>
      reply.header("Access-Control-Allow-Origin", "*").send(discoveryMetadata),
  );
  app.options(
    "/oauth/.well-known/oauth-authorization-server",
    async (_request, reply) => sendPublicCorsPreflight(reply, "GET, OPTIONS"),
  );

  // Hardened RFC 7591 Dynamic Client Registration (public PKCE clients only).
  app.register(async (dcr) => {
    dcr.addHook("onRequest", async (_request, reply) => {
      reply.header("Access-Control-Allow-Origin", "*");
      reply.header("Cache-Control", "no-store");
    });
    dcr.setErrorHandler((error, _request, reply) => {
      if (error instanceof DynamicClientError) {
        return reply.code(error.statusCode).send({
          error: error.error,
          error_description: error.errorDescription,
        });
      }
      const statusCode =
        typeof (error as { statusCode?: unknown }).statusCode === "number"
          ? (error as { statusCode: number }).statusCode
          : 500;
      if (statusCode === 413) {
        return reply.code(413).send({
          error: "invalid_client_metadata",
          error_description: "Registration payload exceeds size limit",
        });
      }
      if (statusCode === 429) {
        return reply.code(429).send({
          error: "temporarily_unavailable",
          error_description: "Too many registration requests",
        });
      }
      if (statusCode >= 400 && statusCode < 500) {
        return reply.code(statusCode).send({
          error: "invalid_client_metadata",
          error_description:
            error instanceof Error
              ? error.message
              : "Invalid registration request",
        });
      }
      throw error;
    });
    dcr.post(
      "/oauth/register",
      { preHandler: credentialRateLimit(15), bodyLimit: 16384 },
      async (request, reply) => {
        const registered = await dynamicClients.register(request.body);
        return reply.code(201).send(registered);
      },
    );
    dcr.options("/oauth/register", async (_request, reply) =>
      sendPublicCorsPreflight(reply, "POST, OPTIONS", "Content-Type"),
    );
  });

  registerOAuthInteractions(
    app,
    db,
    provider,
    applications,
    dynamicClients,
    consents,
  );
  registerOAuthConsentRoutes(app, db, consents);
  app.register(async (scope) => {
    scope.addHook("onRequest", credentialRateLimit(180));
    await scope.register(middie);
    // Authorization query strings and one-time resume identifiers must not enter access logs.
    scope.all("/oauth/*", { logLevel: "silent" }, async (_request, reply) =>
      reply.code(404).send(),
    );
    scope.use("/oauth", (request, response, next) => {
      const subPath = (request.url ?? "/").split("?")[0];
      if (PUBLIC_OAUTH_CORS_PATHS.has(subPath)) {
        response.setHeader("Access-Control-Allow-Origin", "*");
        if (request.method === "OPTIONS") {
          response.setHeader(
            "Access-Control-Allow-Methods",
            "GET, POST, OPTIONS",
          );
          response.setHeader(
            "Access-Control-Allow-Headers",
            "Authorization, Content-Type",
          );
          response.setHeader("Cache-Control", "no-store");
          response.statusCode = 204;
          response.end();
          return;
        }
      }
      // The advertised issuer is configured, never derived from caller-supplied forwarded headers.
      const issuer = new URL(config.issuer);
      request.headers.host = issuer.host;
      request.headers["x-forwarded-proto"] = issuer.protocol.slice(0, -1);
      request.headers["x-forwarded-host"] = issuer.host;
      delete request.headers["x-forwarded-for"];
      request.headers.cookie = (request.headers.cookie ?? "")
        .split(";")
        .map((entry) => entry.trim())
        .filter((entry) =>
          /^asmblyr_oidc_(session|interaction|resume)(\.sig)?=/.test(entry),
        )
        .join("; ");
      response.setHeader("Cache-Control", "no-store");
      response.setHeader("Referrer-Policy", "no-referrer");
      response.setHeader("X-Frame-Options", "DENY");
      void (async () => {
        let allowRemoteFetch = false;
        if (request.method === "GET" && subPath === "/auth") {
          const query = new URL(request.url ?? "/", config.issuer).searchParams;
          const clientId = query.get("client_id") ?? "";
          const resources = query.getAll("resource");
          if (clientId.startsWith("https://") && resources.length === 1) {
            const target = await applications.rowByResourceUri(resources[0]);
            allowRemoteFetch = Boolean(
              target?.enabled && target.allow_dynamic_clients,
            );
          }
        }
        await cimdFetchGate.run({ allowRemoteFetch }, () =>
          provider.callback()(request, response),
        );
      })().catch(next);
    });
  });
  let cleanup: ReturnType<typeof setInterval> | undefined;
  const prune = async () => {
    try {
      await db("public.asmblyr_oauth_state")
        .where("expires_at", "<", db.fn.now())
        .delete();
      await db("public.asmblyr_oauth_grants")
        .where("expires_at", "<", db.fn.now())
        .delete();
      await db("public.asmblyr_oauth_dynamic_clients")
        .where("expires_at", "<", db.fn.now())
        .delete();
    } catch {
      app.log.warn("OAuth state cleanup failed");
    }
  };
  app.addHook("onReady", async () => {
    await prune();
    cleanup = setInterval(
      () => {
        void prune();
      },
      10 * 60 * 1000,
    );
    cleanup.unref();
  });
  app.addHook("onClose", async () => {
    if (cleanup) {
      clearInterval(cleanup);
    }
  });
}
