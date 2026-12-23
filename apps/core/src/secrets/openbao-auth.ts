import { readFile } from "node:fs/promises";
import { SecretError } from "./cipher.js";

export type OpenBaoAuthMethod =
  | "kubernetes"
  | "token-file"
  | "approle"
  | "token";

export interface OpenBaoTokenSource {
  getToken(): Promise<string>;
  invalidate(): void;
  readonly canRefresh: boolean;
}

export interface OpenBaoAuthOptions {
  addr: string;
  method: OpenBaoAuthMethod;
  namespace?: string;
  authMount?: string;
  authRole?: string;
  jwtFile?: string;
  tokenFile?: string;
  token?: string;
  roleId?: string;
  roleIdFile?: string;
  secretId?: string;
  secretIdFile?: string;
}

const DEFAULT_K8S_JWT_FILE =
  "/var/run/secrets/kubernetes.io/serviceaccount/token";
const MAX_TOKEN_LENGTH = 32768;
const MAX_RESPONSE_BYTES = 65536;
const TOKEN_FILE_CACHE_MS = 30_000;
const STATIC_LEASE_CACHE_MS = 300_000;
const MAX_LEASE_CACHE_MS = 600_000;

const VALID_METHODS = new Set<OpenBaoAuthMethod>([
  "kubernetes",
  "token-file",
  "approle",
  "token",
]);

export function normalizeTransitAddr(raw?: string): string {
  const value = raw?.trim() ?? "";
  if (!value) {
    throw new SecretError();
  }

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new SecretError();
  }

  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(
    parsed.hostname,
  );
  if (
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash ||
    (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && loopback))
  ) {
    throw new SecretError();
  }

  return value.replace(/\/+$/, "");
}

export function normalizeTransitPath(raw: string): string {
  const trimmed = raw.trim().replace(/^\/+|\/+$/g, "");
  if (!trimmed || trimmed.length > 120) {
    throw new SecretError();
  }

  const segments = trimmed.split("/");
  for (const segment of segments) {
    if (
      !segment ||
      segment === "." ||
      segment === ".." ||
      !/^[A-Za-z0-9_.-]+$/.test(segment)
    ) {
      throw new SecretError();
    }
  }

  return segments.join("/");
}

export function encodeTransitPath(normalized: string): string {
  return normalized
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

export function normalizeTransitKey(raw: string): string {
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed.length > 120 ||
    trimmed === "." ||
    trimmed === ".." ||
    !/^[A-Za-z0-9_.-]+$/.test(trimmed)
  ) {
    throw new SecretError();
  }

  return trimmed;
}

export function normalizeTransitNamespace(raw?: string): string {
  const trimmed = raw?.trim() ?? "";
  if (!trimmed) {
    return "";
  }

  return normalizeTransitPath(trimmed);
}

export function resolveOpenBaoAuthMethod(
  env: NodeJS.ProcessEnv,
): OpenBaoAuthMethod {
  const explicit = env.SECRETS_TRANSIT_AUTH_METHOD?.trim();
  if (explicit) {
    if (!VALID_METHODS.has(explicit as OpenBaoAuthMethod)) {
      throw new SecretError();
    }
    return explicit as OpenBaoAuthMethod;
  }

  if (env.SECRETS_TRANSIT_TOKEN_FILE?.trim()) {
    return "token-file";
  }
  if (env.SECRETS_TRANSIT_TOKEN?.trim()) {
    return "token";
  }
  if (
    env.SECRETS_TRANSIT_APPROLE_ROLE_ID?.trim() ||
    env.SECRETS_TRANSIT_APPROLE_ROLE_ID_FILE?.trim()
  ) {
    return "approle";
  }

  return "kubernetes";
}

export function openbaoBootstrapConfigured(env: NodeJS.ProcessEnv): boolean {
  try {
    normalizeTransitAddr(env.SECRETS_TRANSIT_ADDR);
    const method = resolveOpenBaoAuthMethod(env);
    if (method === "token-file") {
      return Boolean(env.SECRETS_TRANSIT_TOKEN_FILE?.trim());
    }
    if (method === "token") {
      return Boolean(env.SECRETS_TRANSIT_TOKEN?.trim());
    }
    if (method === "approle") {
      const hasRoleId = Boolean(
        env.SECRETS_TRANSIT_APPROLE_ROLE_ID?.trim() ||
          env.SECRETS_TRANSIT_APPROLE_ROLE_ID_FILE?.trim(),
      );
      const hasSecretId = Boolean(
        env.SECRETS_TRANSIT_APPROLE_SECRET_ID?.trim() ||
          env.SECRETS_TRANSIT_APPROLE_SECRET_ID_FILE?.trim(),
      );
      return hasRoleId && hasSecretId;
    }

    return true;
  } catch {
    return false;
  }
}

function validateTokenValue(value: string): string {
  const trimmed = value.trim();
  if (
    !trimmed ||
    trimmed.length > MAX_TOKEN_LENGTH ||
    /[\r\n\u0000]/.test(trimmed)
  ) {
    throw new SecretError();
  }

  return trimmed;
}

async function readSecretFile(filePath: string): Promise<string> {
  try {
    const content = await readFile(filePath, "utf8");
    return validateTokenValue(content);
  } catch {
    throw new SecretError();
  }
}

function computeCacheUntil(leaseDuration: unknown, nowMs: number): number {
  if (
    typeof leaseDuration !== "number" ||
    !Number.isFinite(leaseDuration) ||
    leaseDuration < 0
  ) {
    throw new SecretError();
  }

  if (leaseDuration === 0) {
    return nowMs + STATIC_LEASE_CACHE_MS;
  }

  const leaseMs = Math.min(leaseDuration * 1000, MAX_LEASE_CACHE_MS);
  const marginMs = Math.min(60_000, Math.floor(leaseMs * 0.2));
  const ttlMs = Math.max(1_000, leaseMs - marginMs);

  return nowMs + ttlMs;
}

/** Single-flight OpenBao/Vault token provider with proactive lease refresh. Never logs credentials. */
export function openbaoTokenProvider(
  options: OpenBaoAuthOptions,
  exchange: typeof fetch = fetch,
  now: () => number = Date.now,
): OpenBaoTokenSource {
  const baseUrl = normalizeTransitAddr(options.addr);
  const namespace = normalizeTransitNamespace(options.namespace);

  if (options.method === "token") {
    const staticToken = validateTokenValue(options.token ?? "");
    return {
      canRefresh: false,
      invalidate() {},
      async getToken() {
        return staticToken;
      },
    };
  }

  let cached: { token: string; until: number } | undefined;
  let pending: Promise<string> | undefined;

  async function login(
    authMount: string,
    payload: Record<string, string>,
  ): Promise<string> {
    const headers: Record<string, string> = {
      "content-type": "application/json",
    };
    if (namespace) {
      headers["x-vault-namespace"] = namespace;
    }

    const response = await exchange(
      `${baseUrl}/v1/auth/${encodeTransitPath(authMount)}/login`,
      {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(15_000),
        headers,
        body: JSON.stringify(payload),
      },
    );

    if (!response.ok) {
      await response.body?.cancel();
      throw new SecretError();
    }

    const text = await response.text();
    if (text.length > MAX_RESPONSE_BYTES) {
      throw new SecretError();
    }

    const parsed = JSON.parse(text) as {
      auth?: { client_token?: unknown; lease_duration?: unknown };
    };
    if (typeof parsed.auth?.client_token !== "string") {
      throw new SecretError();
    }

    const token = validateTokenValue(parsed.auth.client_token);
    const until = computeCacheUntil(parsed.auth.lease_duration ?? 0, now());
    cached = { token, until };

    return token;
  }

  async function refresh(): Promise<string> {
    try {
      if (options.method === "token-file") {
        const filePath = options.tokenFile?.trim();
        if (!filePath) {
          throw new SecretError();
        }
        const token = await readSecretFile(filePath);
        cached = { token, until: now() + TOKEN_FILE_CACHE_MS };
        return token;
      }

      if (options.method === "kubernetes") {
        const role = options.authRole?.trim() ?? "";
        if (!role || role.length > 120 || !/^[A-Za-z0-9_.:-]+$/.test(role)) {
          throw new SecretError();
        }
        const authMount = normalizeTransitPath(
          options.authMount?.trim() || "kubernetes",
        );
        const jwtFile = options.jwtFile?.trim() || DEFAULT_K8S_JWT_FILE;
        const jwt = await readSecretFile(jwtFile);
        return await login(authMount, { role, jwt });
      }

      if (options.method === "approle") {
        const authMount = normalizeTransitPath(
          options.authMount?.trim() || "approle",
        );
        const roleId = options.roleIdFile?.trim()
          ? await readSecretFile(options.roleIdFile.trim())
          : validateTokenValue(options.roleId ?? "");
        const secretId = options.secretIdFile?.trim()
          ? await readSecretFile(options.secretIdFile.trim())
          : validateTokenValue(options.secretId ?? "");
        return await login(authMount, {
          role_id: roleId,
          secret_id: secretId,
        });
      }

      throw new SecretError();
    } catch {
      throw new SecretError();
    }
  }

  return {
    canRefresh: true,
    invalidate() {
      cached = undefined;
    },
    async getToken() {
      if (cached && cached.until > now()) {
        return cached.token;
      }
      pending ??= refresh().finally(() => {
        pending = undefined;
      });
      return pending;
    },
  };
}
