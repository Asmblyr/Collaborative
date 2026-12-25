import { AuthInputError } from "../auth/validation.js";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const DYNAMIC_SCHEME_PATTERN = /^[a-z][a-z0-9+.-]{1,31}$/;

export const BLOCKED_DYNAMIC_REDIRECT_SCHEMES = new Set([
  "http",
  "https",
  "javascript",
  "data",
  "file",
  "vbscript",
  "blob",
  "about",
  "mailto",
  "tel",
  "ftp",
  "ws",
  "wss",
]);

export type DynamicClientErrorCode =
  | "invalid_client_metadata"
  | "invalid_redirect_uri";

export class DynamicClientError extends Error {
  readonly statusCode = 400;

  constructor(
    readonly error: DynamicClientErrorCode,
    readonly errorDescription: string,
  ) {
    super(errorDescription);
  }
}

export interface ValidatedDynamicRedirect {
  uri: string;
  kind: "loopback" | "custom";
  scheme: string;
}

export function normalizeResourceUri(raw: string): string | null {
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed.length > 2048 ||
    CONTROL_CHARS.test(trimmed) ||
    trimmed.includes("*")
  ) {
    return null;
  }

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }

  const isLoopback = LOOPBACK_HOSTS.has(url.hostname);
  const allowedProtocol =
    url.protocol === "https:" || (isLoopback && url.protocol === "http:");
  if (
    !allowedProtocol ||
    url.username ||
    url.password ||
    url.hash ||
    url.search
  ) {
    return null;
  }

  if (url.pathname === "/") {
    return url.origin;
  }
  return `${url.origin}${url.pathname}`;
}

export function parseResourceUri(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length > 2048 ||
    CONTROL_CHARS.test(value)
  ) {
    throw new AuthInputError("Invalid resource URI");
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return "";
  }

  const normalized = normalizeResourceUri(trimmed);
  if (!normalized) {
    throw new AuthInputError(
      "Resource URI requires HTTPS without query, fragment, credentials, or wildcard (HTTP allowed on localhost)",
    );
  }
  return normalized;
}

export function parseDynamicRedirectSchemes(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > 10) {
    throw new AuthInputError("Invalid dynamic redirect schemes");
  }

  const result: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string" || CONTROL_CHARS.test(entry)) {
      throw new AuthInputError("Invalid dynamic redirect scheme");
    }
    const scheme = entry.trim().toLowerCase();
    if (
      !DYNAMIC_SCHEME_PATTERN.test(scheme) ||
      BLOCKED_DYNAMIC_REDIRECT_SCHEMES.has(scheme)
    ) {
      throw new AuthInputError(
        "Dynamic redirect scheme must be a safe custom URI scheme",
      );
    }
    if (!result.includes(scheme)) {
      result.push(scheme);
    }
  }
  return result;
}

export function validateDynamicRedirectUri(
  value: unknown,
): ValidatedDynamicRedirect {
  if (
    typeof value !== "string" ||
    !value ||
    value.length > 2048 ||
    value !== value.trim() ||
    CONTROL_CHARS.test(value) ||
    value.includes("*") ||
    value.includes("#")
  ) {
    throw new DynamicClientError(
      "invalid_redirect_uri",
      "Redirect URI is malformed or contains forbidden characters",
    );
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new DynamicClientError(
      "invalid_redirect_uri",
      "Redirect URI must be an absolute URI",
    );
  }

  if (url.username || url.password || url.hash) {
    throw new DynamicClientError(
      "invalid_redirect_uri",
      "Redirect URI must not contain credentials or fragments",
    );
  }

  if (url.protocol === "http:") {
    if (!LOOPBACK_HOSTS.has(url.hostname)) {
      throw new DynamicClientError(
        "invalid_redirect_uri",
        "HTTP redirect URIs for dynamic clients must use loopback hosts",
      );
    }
    if (url.port === "0") {
      throw new DynamicClientError(
        "invalid_redirect_uri",
        "Loopback redirect URI port must be between 1 and 65535",
      );
    }
    return { uri: value, kind: "loopback", scheme: "http" };
  }

  if (url.protocol === "https:") {
    throw new DynamicClientError(
      "invalid_redirect_uri",
      "External HTTPS redirect URIs are not allowed for dynamic clients",
    );
  }

  const scheme = url.protocol.slice(0, -1).toLowerCase();
  if (
    !DYNAMIC_SCHEME_PATTERN.test(scheme) ||
    BLOCKED_DYNAMIC_REDIRECT_SCHEMES.has(scheme)
  ) {
    throw new DynamicClientError(
      "invalid_redirect_uri",
      "Redirect URI scheme is not allowed for dynamic clients",
    );
  }

  if (!value.toLowerCase().startsWith(`${scheme}://`) || !url.host) {
    throw new DynamicClientError(
      "invalid_redirect_uri",
      "Custom scheme redirect URI must include a valid host",
    );
  }

  return { uri: value, kind: "custom", scheme };
}

export function isRedirectUriAllowedForResource(
  redirectUri: string,
  allowedSchemes: readonly string[],
): boolean {
  let validated: ValidatedDynamicRedirect;
  try {
    validated = validateDynamicRedirectUri(redirectUri);
  } catch {
    return false;
  }

  if (validated.kind === "loopback") {
    return true;
  }
  return allowedSchemes.includes(validated.scheme);
}
