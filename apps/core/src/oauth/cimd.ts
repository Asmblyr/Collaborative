import { isIP } from "node:net";
import { isBlockedIp } from "../auth/sso/avatar-validation.js";
import {
  DynamicClientError,
  UNSAFE_CONTROL_CHARS,
  validateDynamicRedirectUri,
} from "./resource-uri.js";

export const CIMD_TIMEOUT_MS = 3000;
export const CIMD_MAX_BYTES = 16384;
export const CIMD_MIN_TTL_SECONDS = 60;
export const CIMD_MAX_TTL_SECONDS = 900;
export const CIMD_DEFAULT_TTL_SECONDS = 300;

const ALLOWED_GRANTS = new Set(["authorization_code", "refresh_token"]);

export interface ParsedCimdMetadata {
  clientId: string;
  clientName: string;
  redirectUris: string[];
  grantTypes: string[];
  ttlSeconds: number;
}

export function isBlockedCimdIp(address: string): boolean {
  return isBlockedIp(address);
}

function hasAuthorityUserinfo(raw: string): boolean {
  const schemeEnd = raw.indexOf("://");
  if (schemeEnd === -1) {
    return false;
  }
  const rest = raw.slice(schemeEnd + 3);
  const end = rest.search(/[/?#]/);
  const authority = end === -1 ? rest : rest.slice(0, end);
  return authority.includes("@");
}

export function validateCimdClientId(raw: string): URL | null {
  if (
    !raw ||
    raw.length > 2048 ||
    UNSAFE_CONTROL_CHARS.test(raw) ||
    raw.includes("?") ||
    raw.includes("#") ||
    raw.includes("\\") ||
    hasAuthorityUserinfo(raw)
  ) {
    return null;
  }

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }

  if (
    url.protocol !== "https:" ||
    url.port !== "" ||
    url.pathname === "/" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.href !== raw
  ) {
    return null;
  }

  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    !hostname ||
    isIP(hostname) !== 0 ||
    !hostname.includes(".") ||
    hostname.endsWith(".") ||
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname.endsWith(".home.arpa") ||
    hostname.endsWith(".cluster.local")
  ) {
    return null;
  }

  return url;
}

export function parseCimdCacheTtl(cacheControl: string | undefined): number {
  if (!cacheControl) {
    return CIMD_DEFAULT_TTL_SECONDS;
  }

  const match = /(?:^|,)\s*max-age\s*=\s*(\d+)\s*(?:,|$)/i.exec(cacheControl);
  if (!match) {
    return CIMD_DEFAULT_TTL_SECONDS;
  }

  const parsed = Number.parseInt(match[1], 10);
  if (!Number.isFinite(parsed)) {
    return CIMD_DEFAULT_TTL_SECONDS;
  }
  return Math.max(CIMD_MIN_TTL_SECONDS, Math.min(CIMD_MAX_TTL_SECONDS, parsed));
}

export function parseCimdMetadata(
  clientId: string,
  body: unknown,
): Omit<ParsedCimdMetadata, "ttlSeconds"> {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new DynamicClientError(
      "invalid_client_metadata",
      "CIMD document must be a JSON object",
    );
  }

  const input = body as Record<string, unknown>;
  if (input.client_id !== clientId) {
    throw new DynamicClientError(
      "invalid_client_metadata",
      "CIMD client_id does not match document URL",
    );
  }

  if (input.token_endpoint_auth_method !== "none") {
    throw new DynamicClientError(
      "invalid_client_metadata",
      "CIMD clients must use token_endpoint_auth_method=none",
    );
  }

  if (
    !Array.isArray(input.redirect_uris) ||
    !input.redirect_uris.length ||
    input.redirect_uris.length > 8
  ) {
    throw new DynamicClientError(
      "invalid_redirect_uri",
      "CIMD document must contain 1 to 8 redirect_uris",
    );
  }

  const redirectUris = [
    ...new Set(
      input.redirect_uris.map((uri) => validateDynamicRedirectUri(uri).uri),
    ),
  ];

  let grantTypes = ["authorization_code", "refresh_token"];
  if (input.grant_types !== undefined) {
    if (
      !Array.isArray(input.grant_types) ||
      !input.grant_types.length ||
      input.grant_types.some(
        (grant) => typeof grant !== "string" || !ALLOWED_GRANTS.has(grant),
      ) ||
      !input.grant_types.includes("authorization_code")
    ) {
      throw new DynamicClientError(
        "invalid_client_metadata",
        "CIMD grant_types are not supported",
      );
    }
    grantTypes = [...new Set(input.grant_types as string[])];
  }

  if (input.response_types !== undefined) {
    if (
      !Array.isArray(input.response_types) ||
      input.response_types.length !== 1 ||
      input.response_types[0] !== "code"
    ) {
      throw new DynamicClientError(
        "invalid_client_metadata",
        "CIMD response_types must be ['code']",
      );
    }
  }

  let clientName = new URL(clientId).hostname;
  if (input.client_name !== undefined) {
    if (
      typeof input.client_name !== "string" ||
      input.client_name.length > 120 ||
      UNSAFE_CONTROL_CHARS.test(input.client_name)
    ) {
      throw new DynamicClientError(
        "invalid_client_metadata",
        "CIMD client_name is invalid",
      );
    }
    const trimmed = input.client_name.trim();
    if (trimmed) {
      clientName = trimmed;
    }
  }

  return { clientId, clientName, redirectUris, grantTypes };
}
