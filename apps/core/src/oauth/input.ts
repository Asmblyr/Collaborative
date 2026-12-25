import { AuthInputError } from "../auth/validation.js";
import { parseApplicationAccess, type ApplicationAccess } from "./access.js";
import {
  UNSAFE_CONTROL_CHARS,
  parseDynamicRedirectSchemes,
  parseResourceUri,
} from "./resource-uri.js";

export const DEFAULT_REFRESH_TOKEN_TTL = 43200;
export const MIN_REFRESH_TOKEN_TTL = 600;
export const MAX_REFRESH_TOKEN_TTL = 2592000;

export interface ApplicationInput extends ApplicationAccess {
  name: string;
  description: string;
  enabled: boolean;
  clientType: "public" | "confidential";
  redirectUris: string[];
  userIds: string[];
  audience: string;
  scopes: string[];
  policyManaged?: boolean;
  scopeLabels?: Record<string, string>;
  allowRefreshTokens?: boolean;
  refreshTokenTtl?: number;
  requirePkce?: boolean;
  resourceUri?: string;
  allowDynamicClients?: boolean;
  dynamicRedirectSchemes?: string[];
}

export interface ParseApplicationOptions {
  allowDeferredPolicyAudience?: boolean;
}

function text(
  value: unknown,
  label: string,
  max: number,
  empty = false,
): string {
  if (
    typeof value !== "string" ||
    (!empty && !value.trim()) ||
    value.length > max ||
    UNSAFE_CONTROL_CHARS.test(value)
  )
    throw new AuthInputError(`Invalid ${label}`);
  return value.trim();
}

function strings(value: unknown, label: string, max: number): string[] {
  if (!Array.isArray(value) || value.length > max)
    throw new AuthInputError(`Invalid ${label}`);
  return [...new Set(value.map((entry) => text(entry, label, 2048)))];
}

export function parseApplication(
  value: unknown,
  options: ParseApplicationOptions = {},
): ApplicationInput {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new AuthInputError("Invalid application");
  const input = value as Record<string, unknown>;
  const allowed = [
    "name",
    "description",
    "enabled",
    "clientType",
    "redirectUris",
    "userIds",
    "accessMode",
    "emailDomains",
    "audience",
    "scopes",
    "policyManaged",
    "scopeLabels",
    "allowRefreshTokens",
    "refreshTokenTtl",
    "requirePkce",
    "resourceUri",
    "allowDynamicClients",
    "dynamicRedirectSchemes",
  ];
  if (Object.keys(input).some((key) => !allowed.includes(key))) {
    throw new AuthInputError("Unknown application setting");
  }
  const name = text(input.name, "name", 120);
  const description = text(input.description, "description", 1000, true);
  if (typeof input.enabled !== "boolean") {
    throw new AuthInputError("Invalid enabled value");
  }
  if (input.clientType !== "public" && input.clientType !== "confidential") {
    throw new AuthInputError("Invalid client type");
  }

  const resourceUri =
    input.resourceUri !== undefined
      ? parseResourceUri(input.resourceUri)
      : undefined;
  if (
    input.allowDynamicClients !== undefined &&
    typeof input.allowDynamicClients !== "boolean"
  ) {
    throw new AuthInputError("Invalid dynamic clients setting");
  }
  const allowDynamicClients = input.allowDynamicClients as boolean | undefined;
  const dynamicRedirectSchemes =
    input.dynamicRedirectSchemes !== undefined
      ? parseDynamicRedirectSchemes(input.dynamicRedirectSchemes)
      : undefined;

  const isUpdate = options.allowDeferredPolicyAudience === true;
  if (allowDynamicClients === true) {
    if (resourceUri === "" || (!isUpdate && resourceUri === undefined)) {
      throw new AuthInputError("Dynamic clients require a resource URI");
    }
  }
  if (
    dynamicRedirectSchemes?.length &&
    (allowDynamicClients === false ||
      (!isUpdate && allowDynamicClients !== true))
  ) {
    throw new AuthInputError(
      "Dynamic redirect schemes require dynamic clients to be enabled",
    );
  }

  const redirectUris = strings(input.redirectUris, "redirect URI", 10);
  const mayOmitRedirectUris =
    allowDynamicClients === true ||
    (isUpdate && allowDynamicClients === undefined);
  if (!redirectUris.length && !mayOmitRedirectUris) {
    throw new AuthInputError("At least one redirect URI is required");
  }
  for (const uri of redirectUris) {
    let url: URL;
    try {
      url = new URL(uri);
    } catch {
      throw new AuthInputError("Invalid redirect URI");
    }
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    const insecure =
      url.protocol !== "https:" && !(local && url.protocol === "http:");
    if (
      insecure ||
      url.username ||
      url.password ||
      url.hash ||
      uri.includes("*")
    ) {
      throw new AuthInputError(
        "Redirect URI requires HTTPS, no wildcard or fragment (HTTP allowed on localhost)",
      );
    }
  }

  const clientType: "public" | "confidential" = input.clientType;
  if (clientType === "confidential" && !redirectUris.length) {
    throw new AuthInputError(
      "Confidential applications require at least one redirect URI",
    );
  }

  const userIds = strings(input.userIds, "user ID", 1000);
  if (
    userIds.some(
      (id) =>
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          id,
        ),
    )
  ) {
    throw new AuthInputError("Invalid user ID");
  }
  const rawAudience = text(input.audience, "audience", 2048, true);
  const audience = rawAudience || (resourceUri ?? "");
  const scopes = strings(input.scopes, "scope", 30);
  if (
    scopes.some(
      (scope) =>
        !/^[\x21\x23-\x5b\x5d-\x7e]{1,160}$/.test(scope) ||
        ["openid", "profile", "email", "groups", "offline_access"].includes(
          scope,
        ),
    )
  ) {
    throw new AuthInputError("Invalid service scope");
  }
  if (
    input.policyManaged !== undefined &&
    typeof input.policyManaged !== "boolean"
  ) {
    throw new AuthInputError("Invalid policy management setting");
  }
  const deferAudienceCheck = isUpdate && input.policyManaged === undefined;
  if (
    scopes.length &&
    !audience &&
    !input.policyManaged &&
    !deferAudienceCheck
  ) {
    throw new AuthInputError("Service scopes require an audience");
  }
  if (
    input.allowRefreshTokens !== undefined &&
    typeof input.allowRefreshTokens !== "boolean"
  ) {
    throw new AuthInputError("Invalid refresh token setting");
  }
  if (
    input.refreshTokenTtl !== undefined &&
    (typeof input.refreshTokenTtl !== "number" ||
      !Number.isInteger(input.refreshTokenTtl) ||
      input.refreshTokenTtl < MIN_REFRESH_TOKEN_TTL ||
      input.refreshTokenTtl > MAX_REFRESH_TOKEN_TTL)
  ) {
    throw new AuthInputError("Invalid refresh token lifetime");
  }
  if (
    input.requirePkce !== undefined &&
    typeof input.requirePkce !== "boolean"
  ) {
    throw new AuthInputError("Invalid PKCE setting");
  }
  if (clientType === "public" && input.requirePkce === false) {
    throw new AuthInputError("Public applications require PKCE");
  }
  let scopeLabels: Record<string, string> | undefined;
  if (input.scopeLabels !== undefined) {
    if (
      !input.scopeLabels ||
      typeof input.scopeLabels !== "object" ||
      Array.isArray(input.scopeLabels)
    ) {
      throw new AuthInputError("Invalid permission labels");
    }
    scopeLabels = Object.fromEntries(
      Object.entries(input.scopeLabels).map(([scope, label]) => {
        if (!scopes.includes(scope)) {
          throw new AuthInputError("Unknown permission label");
        }
        return [scope, text(label, "permission label", 120)];
      }),
    );
  }
  const access = parseApplicationAccess(input);
  return {
    ...access,
    name,
    description,
    enabled: input.enabled,
    clientType,
    redirectUris,
    userIds: access.accessMode === "all" ? [] : userIds,
    audience,
    scopes,
    policyManaged: input.policyManaged as boolean | undefined,
    scopeLabels,
    allowRefreshTokens: input.allowRefreshTokens as boolean | undefined,
    refreshTokenTtl: input.refreshTokenTtl as number | undefined,
    requirePkce: input.requirePkce as boolean | undefined,
    resourceUri,
    allowDynamicClients,
    dynamicRedirectSchemes,
  };
}
