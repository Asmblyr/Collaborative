import { randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Knex } from "knex";
import type { FileStorage } from "../../files/storage/types.js";
import type { RuntimeSource } from "../../shared/runtime-source.js";
import type { SsoService } from "../sso/service.js";
import { parseSsoCallback, safeReturnTo, SsoError } from "../sso/input.js";
import { credentialRateLimit } from "../rate-limit.js";
import { AuthInputError, InvalidCredentialsError } from "../validation.js";
import {
  cookieValue,
  requireBrowserOrigin,
  setCookie,
  type BrowserConfig,
} from "./cookies.js";
import { startBrowserSession } from "./sessions.js";

interface BrowserSsoStartInput {
  intent: "login" | "link";
  returnTo: string;
}

function parseBrowserSsoStartBody(body: unknown): BrowserSsoStartInput {
  if (body === undefined || body === null) {
    return { intent: "login", returnTo: "/" };
  }

  if (typeof body !== "object" || Array.isArray(body)) {
    throw new AuthInputError("SSO start request must be an object");
  }

  const record = body as Record<string, unknown>;
  const allowedKeys = new Set(["intent", "next"]);
  if (Object.keys(record).some((key) => !allowedKeys.has(key))) {
    throw new AuthInputError("Unknown SSO start property");
  }

  const intent = record.intent ?? "login";
  if (intent !== "login" && intent !== "link") {
    throw new AuthInputError("SSO intent must be login or link");
  }

  if (record.next !== undefined && typeof record.next !== "string") {
    throw new AuthInputError("SSO redirect target must be a string");
  }

  return {
    intent,
    returnTo:
      intent === "link" ? "/settings?tab=security" : safeReturnTo(record.next),
  };
}

export function registerBrowserSso(
  app: FastifyInstance,
  database: Knex | null,
  sso: SsoService,
  config: BrowserConfig,
  storage?: RuntimeSource<FileStorage>,
): void {
  app.register(async (scope) => {
    scope.addContentTypeParser(
      "application/x-www-form-urlencoded",
      { parseAs: "string", bodyLimit: 8192 },
      (_request, body, done) => {
        done(null, Object.fromEntries(new URLSearchParams(String(body))));
      },
    );
    const db = () => {
      if (!database) {
        throw Object.assign(new Error("Database unavailable"), {
          statusCode: 503,
        });
      }
      return database;
    };
    const failure = (link: boolean, error: unknown) => {
      const code =
        error instanceof SsoError ? error.code : "SSO_PROVIDER_UNAVAILABLE";
      return `${link ? "/settings?tab=security&" : "/login?"}sso=${encodeURIComponent(code)}`;
    };
    const beginBrowserSso = async (
      provider: string,
      input: BrowserSsoStartInput,
      request: FastifyRequest,
      reply: FastifyReply,
    ): Promise<string> => {
      const browserToken = randomBytes(32).toString("base64url");
      const result = await sso.start(
        db(),
        provider,
        {
          browserToken,
          intent: input.intent,
          returnTo: input.returnTo,
          uiOrigin: config.origin,
        },
        request.headers.authorization,
      );

      const path = `/sign/sso/${provider}`;
      setCookie(
        reply,
        config,
        `${config.prefix}_sso_${provider}`,
        browserToken,
        600,
        path,
      );
      setCookie(
        reply,
        config,
        `${config.prefix}_sso_intent_${provider}`,
        input.intent,
        600,
        path,
      );

      return result.authorizationUrl;
    };

    scope.post<{ Params: { provider: string } }>(
      "/auth/browser/sso/:provider/start",
      { preHandler: credentialRateLimit(60) },
      async (request, reply) => {
        requireBrowserOrigin(request, config);

        const { provider } = request.params;
        if (!sso.providers.some((entry) => entry.id === provider)) {
          return reply.code(404).send();
        }

        const input = parseBrowserSsoStartBody(request.body);
        reply
          .header("Cache-Control", "no-store")
          .header("Referrer-Policy", "no-referrer");

        if (!database) {
          throw Object.assign(new Error("Database unavailable"), {
            statusCode: 503,
          });
        }

        try {
          const url = await beginBrowserSso(provider, input, request, reply);
          return reply.send({ data: { url } });
        } catch (error) {
          if (
            error instanceof SsoError ||
            error instanceof InvalidCredentialsError
          ) {
            throw error;
          }

          return reply.code(503).send({
            code: "SSO_PROVIDER_UNAVAILABLE",
            message: "Sign-in provider is temporarily unavailable",
            details: {},
            requestId: request.id,
          });
        }
      },
    );

    scope.post<{ Params: { provider: string } }>(
      "/sign/sso/:provider",
      { preHandler: credentialRateLimit(60) },
      async (request, reply) => {
        requireBrowserOrigin(request, config);
        const { provider } = request.params;
        if (!sso.providers.some((entry) => entry.id === provider)) {
          return reply.code(404).send();
        }
        const form = request.body as Record<string, unknown> | undefined;
        const link = form?.intent === "link";
        reply
          .header("Cache-Control", "no-store")
          .header("Referrer-Policy", "no-referrer");
        try {
          const authorizationUrl = await beginBrowserSso(
            provider,
            {
              intent: link ? "link" : "login",
              returnTo: link
                ? "/settings?tab=security"
                : safeReturnTo(form?.next),
            },
            request,
            reply,
          );
          return reply.redirect(authorizationUrl, 303);
        } catch (error) {
          return reply.redirect(failure(link, error), 303);
        }
      },
    );
    scope.get<{ Params: { provider: string } }>(
      "/sign/sso/:provider/callback",
      { preHandler: credentialRateLimit(120) },
      async (request, reply) => {
        const { provider } = request.params;
        if (!sso.providers.some((entry) => entry.id === provider)) {
          return reply.code(404).send();
        }
        const name = `${config.prefix}_sso_${provider}`;
        const intent = `${config.prefix}_sso_intent_${provider}`;
        const link = cookieValue(request, intent) === "link";
        reply
          .header("Cache-Control", "no-store")
          .header("Referrer-Policy", "no-referrer");
        for (const cookie of [name, intent]) {
          setCookie(reply, config, cookie, "", 0, `/sign/sso/${provider}`);
        }
        try {
          const input = parseSsoCallback({
            browserToken: cookieValue(request, name),
            query: request.url.split("?")[1] ?? "",
          });
          const result = await sso.complete(
            db(),
            provider,
            input,
            request.headers.authorization,
            request.headers["user-agent"],
            {
              storage,
              requestId: request.id,
              onAvatarError: (providerId, reason) =>
                app.log.warn(
                  { provider: providerId, reason },
                  "SSO avatar sync skipped",
                ),
            },
          );
          if (result.intent === "login") {
            await startBrowserSession(db(), result.tokens, reply, config);
          }
          return reply.redirect(
            result.intent === "link"
              ? "/settings?tab=security&sso=SSO_LINKED"
              : safeReturnTo(result.returnTo),
            303,
          );
        } catch (error) {
          return reply.redirect(failure(link, error), 303);
        }
      },
    );
  });
}
