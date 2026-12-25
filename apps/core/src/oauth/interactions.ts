import type { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import type { Knex } from "knex";
import type { Provider } from "oidc-provider";
import { authenticateAccess } from "../auth/tokens.js";
import type { ApplicationRow, OAuthApplications } from "./applications.js";
import type { OAuthDynamicClients } from "./dynamic-clients.js";
import { consentRequest, type OAuthConsents } from "./consents.js";
import {
  isRedirectUriAllowedForResource,
  normalizeResourceUri,
} from "./resource-uri.js";

const OIDC_SCOPES = new Set([
  "openid",
  "profile",
  "email",
  "groups",
  "offline_access",
]);

interface InteractionTarget {
  isDynamicClient: boolean;
  clientKind: "dcr" | "cimd" | null;
  clientOrigin: string | null;
  clientId: string;
  clientName: string;
  targetApp: ApplicationRow;
  targetResource?: string;
  redirectUri: string;
}

async function resolveInteractionTarget(
  params: Record<string, unknown>,
  apps: OAuthApplications,
  dynamicClients: OAuthDynamicClients,
): Promise<InteractionTarget> {
  const clientId = String(params.client_id ?? "");
  const redirectUri = String(params.redirect_uri ?? "");
  const rawResource =
    typeof params.resource === "string" ? params.resource : undefined;

  const staticApp = await apps.row(clientId);
  if (staticApp) {
    if (!staticApp.enabled || !staticApp.redirect_uris.length) {
      throw Object.assign(new Error("Application unavailable"), {
        statusCode: 404,
      });
    }
    const effectiveAudience =
      staticApp.audience || staticApp.resource_uri || "";
    let targetResource: string | undefined;
    if (rawResource) {
      const normalized = normalizeResourceUri(rawResource);
      const matches =
        rawResource === `urn:asmblyr:application:${staticApp.id}` ||
        (staticApp.resource_uri !== null &&
          normalized === staticApp.resource_uri);
      if (!matches) {
        throw Object.assign(new Error("Invalid resource target"), {
          statusCode: 400,
        });
      }
      targetResource = rawResource;
    } else if (effectiveAudience) {
      targetResource = `urn:asmblyr:application:${staticApp.id}`;
    }
    return {
      isDynamicClient: false,
      clientKind: null,
      clientOrigin: null,
      clientId: staticApp.id,
      clientName: staticApp.name,
      targetApp: staticApp,
      targetResource,
      redirectUri,
    };
  }

  if (!rawResource) {
    throw Object.assign(new Error("Resource indicator is required"), {
      statusCode: 400,
    });
  }
  const normalized = normalizeResourceUri(rawResource);
  const resourceApp = normalized
    ? await apps.rowByResourceUri(normalized)
    : undefined;
  if (!resourceApp?.enabled || !resourceApp.allow_dynamic_clients) {
    throw Object.assign(new Error("Application unavailable"), {
      statusCode: 403,
    });
  }
  if (
    !isRedirectUriAllowedForResource(
      redirectUri,
      resourceApp.dynamic_redirect_schemes ?? [],
    )
  ) {
    throw Object.assign(
      new Error("Redirect URI is not allowed for this resource"),
      {
        statusCode: 400,
      },
    );
  }
  // Validate target resource first, then allow refreshing an expired CIMD cache during consent.
  const dynamicClient = await dynamicClients.find(clientId, {
    allowRemoteFetch: true,
  });
  if (!dynamicClient) {
    throw Object.assign(new Error("Application unavailable"), {
      statusCode: 404,
    });
  }
  return {
    isDynamicClient: true,
    clientKind: dynamicClient.kind,
    clientOrigin:
      dynamicClient.kind === "cimd"
        ? new URL(dynamicClient.client_id).origin
        : null,
    clientId: dynamicClient.client_id,
    clientName: dynamicClient.client_name,
    targetApp: resourceApp,
    targetResource: rawResource,
    redirectUri,
  };
}

export function registerOAuthInteractions(
  app: FastifyInstance,
  db: Knex,
  provider: Provider,
  apps: OAuthApplications,
  dynamicClients: OAuthDynamicClients,
  consents: OAuthConsents,
) {
  const path = "/oauth-interactions/:uid";
  app.get<{ Params: { uid: string } }>(path, async (request, reply) => {
    const user = await authenticateAccess(db, request.headers.authorization);
    const details = await provider.interactionDetails(request.raw, reply.raw);
    if (details.uid !== request.params.uid) {
      throw Object.assign(new Error("Invalid interaction"), {
        statusCode: 400,
      });
    }
    const target = await resolveInteractionTarget(
      details.params,
      apps,
      dynamicClients,
    );
    const targetApp = target.targetApp;
    return reply.header("Cache-Control", "no-store").send({
      data: {
        uid: details.uid,
        userId: user.id,
        email: user.email,
        name: targetApp.name,
        description: targetApp.description,
        clientName: target.clientName,
        isDynamicClient: target.isDynamicClient,
        clientKind: target.clientKind,
        clientOrigin: target.clientOrigin,
        ...(targetApp.resource_uri
          ? { resourceUri: targetApp.resource_uri }
          : {}),
        redirectUri: target.redirectUri,
        scopes: details.params.scope ?? "",
        allowRefreshTokens: targetApp.allow_refresh_tokens,
        allowed: await apps.allowed(targetApp.id, user.id),
        servicePermissions: (
          await apps.serviceScopes(targetApp.id, user.id)
        ).map((scope) => ({
          scope,
          name: targetApp.scope_labels[scope] ?? scope,
        })),
        canReuseConsent: target.isDynamicClient
          ? false
          : await consents.canReuse(
              targetApp.id,
              user.id,
              consentRequest(details.params),
            ),
      },
    });
  });

  const complete = async (
    request: FastifyRequest<{ Params: { uid: string } }>,
    reply: FastifyReply,
  ) => {
    const user = await authenticateAccess(db, request.headers.authorization);
    const input = request.body as Record<string, unknown> | null;
    if (
      !input ||
      typeof input.approve !== "boolean" ||
      input.userId !== user.id ||
      (input.reuse !== undefined && typeof input.reuse !== "boolean")
    ) {
      throw Object.assign(
        new Error("Account changed; reload the authorization page"),
        {
          statusCode: 400,
        },
      );
    }
    const expectedServiceScopes = input.serviceScopes;
    if (
      expectedServiceScopes !== undefined &&
      (!Array.isArray(expectedServiceScopes) ||
        expectedServiceScopes.length > 30 ||
        expectedServiceScopes.some(
          (scope) => typeof scope !== "string" || scope.length > 160,
        ))
    ) {
      throw Object.assign(new Error("Invalid application permissions"), {
        statusCode: 400,
      });
    }
    const details = await provider.interactionDetails(request.raw, reply.raw);
    if (details.uid !== request.params.uid) {
      throw Object.assign(new Error("Invalid interaction"), {
        statusCode: 400,
      });
    }
    const target = await resolveInteractionTarget(
      details.params,
      apps,
      dynamicClients,
    );
    const allowed = await apps.allowed(target.targetApp.id, user.id);
    let result: Parameters<Provider["interactionResult"]>[2] = {
      error: "access_denied",
    };
    if (input.approve && allowed) {
      const parsedRequest = consentRequest(details.params);
      const effectiveScopes = parsedRequest.scopes.length
        ? parsedRequest.scopes
        : ["openid"];
      const reuse = target.isDynamicClient ? false : input.reuse === true;
      const authorization = await consents.authorize(
        target.targetApp.id,
        user.id,
        { ...parsedRequest, scopes: effectiveScopes },
        reuse,
        expectedServiceScopes as string[] | undefined,
        {
          clientId: target.clientId,
          isDynamicClient: target.isDynamicClient,
          resourceUri: target.targetResource,
          redirectUri: target.redirectUri,
        },
      );
      const scopes = effectiveScopes.join(" ");
      const grant = new provider.Grant({
        accountId: user.id,
        clientId: target.clientId,
      });
      grant.jti = authorization.grantId;
      grant.exp = Math.floor(Date.now() / 1000) + authorization.grantTtlSeconds;
      const oidcScopes = effectiveScopes.filter((scope) =>
        OIDC_SCOPES.has(scope),
      );
      if (oidcScopes.length) {
        grant.addOIDCScope(oidcScopes.join(" "));
      }
      if (target.targetResource) {
        grant.addResourceScope(target.targetResource, scopes);
      }
      if (target.isDynamicClient) {
        await dynamicClients.touchLastUsed(target.clientId);
      }
      result = {
        login: { accountId: user.id, remember: false },
        consent: { grantId: await grant.save() },
      };
    }
    const redirectTo = await provider.interactionResult(
      request.raw,
      reply.raw,
      result,
      {
        mergeWithLastSubmission: false,
      },
    );
    return reply
      .header("Cache-Control", "no-store")
      .send({ data: { redirectTo } });
  };
  app.post(path, complete);
  // /oauth/interaction belongs to UI; this separate prefix belongs to Core.
  app.post("/oauth/complete/:uid", complete);
}
