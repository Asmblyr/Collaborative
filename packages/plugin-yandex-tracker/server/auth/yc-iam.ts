import {
  constants,
  createHash,
  createPrivateKey,
  sign,
  type KeyObject,
} from "node:crypto";
import { EndpointError } from "@asmblyr-collaborative/kit";
import type { TrackerAuthMode, TrackerOrgType } from "../../shared/types.ts";

const IAM_TOKEN_ENDPOINT = "https://iam.api.cloud.yandex.net/iam/v1/tokens";
const IAM_EARLY_REFRESH_MS = 10 * 60 * 1000;
const IAM_FALLBACK_TTL_MS = 60 * 60 * 1000;
const JWT_LIFETIME_SECONDS = 3600;

export interface YandexServiceAccountKey {
  id: string;
  service_account_id: string;
  private_key: string;
}

interface CachedIamToken {
  token: string;
  refreshAt: number;
}

const iamTokenCache = new Map<string, CachedIamToken>();
const iamInFlight = new Map<string, Promise<string>>();

export function clearIamTokenCache(): void {
  iamTokenCache.clear();
  iamInFlight.clear();
}

function base64UrlEncode(input: Buffer | string): string {
  const buffer = typeof input === "string" ? Buffer.from(input, "utf8") : input;
  return buffer
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function normalizePem(raw: string): string {
  // Yandex Cloud key downloads sometimes contain a leading descriptive comment line before BEGIN PRIVATE KEY.
  const start = raw.indexOf("-----BEGIN ");
  return (start >= 0 ? raw.slice(start) : raw).trim();
}

export function parseYandexServiceAccountKey(rawJson: string): {
  key: YandexServiceAccountKey;
  privateKey: KeyObject;
  fingerprint: string;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new EndpointError(
      400,
      "TRACKER_CREDENTIALS_INVALID",
      "Некорректный JSON-ключ сервисного аккаунта Yandex Cloud",
    );
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new EndpointError(
      400,
      "TRACKER_CREDENTIALS_INVALID",
      "JSON-ключ сервисного аккаунта должен быть объектом",
    );
  }

  const record = parsed as Record<string, unknown>;
  const id = typeof record.id === "string" ? record.id.trim() : "";
  const serviceAccountId =
    typeof record.service_account_id === "string"
      ? record.service_account_id.trim()
      : "";
  const rawPrivateKey =
    typeof record.private_key === "string"
      ? normalizePem(record.private_key)
      : "";

  if (!id || !serviceAccountId || !rawPrivateKey) {
    throw new EndpointError(
      400,
      "TRACKER_CREDENTIALS_INVALID",
      "JSON-ключ должен содержать поля id, service_account_id и private_key",
    );
  }

  let privateKey: KeyObject;
  try {
    privateKey = createPrivateKey(rawPrivateKey);
  } catch {
    throw new EndpointError(
      400,
      "TRACKER_CREDENTIALS_INVALID",
      "Не удалось прочитать приватный ключ (private_key) из JSON сервисного аккаунта",
    );
  }

  const fingerprint = createHash("sha256")
    .update(`${id}:${serviceAccountId}:${rawPrivateKey}`)
    .digest("hex");

  return {
    key: {
      id,
      service_account_id: serviceAccountId,
      private_key: rawPrivateKey,
    },
    privateKey,
    fingerprint,
  };
}

/** Signs a Yandex Cloud IAM exchange JWT with PS256 (RSA-PSS SHA-256, saltLength 32). */
export function createYandexIamJwt(
  key: YandexServiceAccountKey,
  privateKey: KeyObject,
  nowSeconds = Math.floor(Date.now() / 1000),
): string {
  const header = {
    typ: "JWT",
    alg: "PS256",
    kid: key.id,
  };
  const payload = {
    iss: key.service_account_id,
    aud: IAM_TOKEN_ENDPOINT,
    iat: nowSeconds,
    exp: nowSeconds + JWT_LIFETIME_SECONDS,
  };
  const signingInput = `${base64UrlEncode(JSON.stringify(header))}.${base64UrlEncode(JSON.stringify(payload))}`;
  const signature = sign("sha256", Buffer.from(signingInput, "utf8"), {
    key: privateKey,
    padding: constants.RSA_PKCS1_PSS_PADDING,
    saltLength: 32,
  });
  return `${signingInput}.${base64UrlEncode(signature)}`;
}

export async function exchangeYandexIamToken(
  rawKeyJson: string,
  options: {
    fetchImpl?: typeof fetch;
    now?: () => number;
    signal?: AbortSignal;
    forceRefresh?: boolean;
  } = {},
): Promise<string> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? Date.now;
  const { key, privateKey, fingerprint } =
    parseYandexServiceAccountKey(rawKeyJson);

  if (!options.forceRefresh) {
    const cached = iamTokenCache.get(fingerprint);
    if (cached && cached.refreshAt > now()) {
      return cached.token;
    }
  }

  const existingPromise = !options.forceRefresh
    ? iamInFlight.get(fingerprint)
    : undefined;
  if (existingPromise) {
    return existingPromise;
  }

  const exchange = (async () => {
    const jwt = createYandexIamJwt(key, privateKey, Math.floor(now() / 1000));
    const signal = options.signal
      ? AbortSignal.any([options.signal, AbortSignal.timeout(15_000)])
      : AbortSignal.timeout(15_000);

    let response: Response;
    try {
      response = await fetchImpl(IAM_TOKEN_ENDPOINT, {
        method: "POST",
        redirect: "error",
        signal,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jwt }),
      });
    } catch {
      throw new EndpointError(
        502,
        "TRACKER_IAM_UNAVAILABLE",
        "Не удалось связаться с Yandex Cloud IAM для получения токена",
      );
    }

    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw new EndpointError(
        502,
        "TRACKER_IAM_REJECTED",
        `Yandex Cloud IAM отклонил обмен ключа (HTTP ${response.status})`,
      );
    }

    const text = await response.text();
    if (text.length > 65_536) {
      throw new EndpointError(
        502,
        "TRACKER_IAM_INVALID",
        "Некорректный ответ Yandex Cloud IAM",
      );
    }

    let parsed: { iamToken?: unknown; expiresAt?: unknown };
    try {
      parsed = JSON.parse(text) as { iamToken?: unknown; expiresAt?: unknown };
    } catch {
      throw new EndpointError(
        502,
        "TRACKER_IAM_INVALID",
        "Некорректный JSON-ответ Yandex Cloud IAM",
      );
    }

    if (
      typeof parsed.iamToken !== "string" ||
      !parsed.iamToken.trim() ||
      parsed.iamToken.length > 32_768
    ) {
      throw new EndpointError(
        502,
        "TRACKER_IAM_INVALID",
        "Ответ Yandex Cloud IAM не содержит iamToken",
      );
    }

    const expiresMs =
      typeof parsed.expiresAt === "string"
        ? Date.parse(parsed.expiresAt)
        : Number.NaN;
    const validUntil = Number.isFinite(expiresMs)
      ? Math.max(now() + 60_000, expiresMs - IAM_EARLY_REFRESH_MS)
      : now() + IAM_FALLBACK_TTL_MS - IAM_EARLY_REFRESH_MS;

    iamTokenCache.set(fingerprint, {
      token: parsed.iamToken,
      refreshAt: validUntil,
    });
    return parsed.iamToken;
  })().finally(() => {
    iamInFlight.delete(fingerprint);
  });

  iamInFlight.set(fingerprint, exchange);
  return exchange;
}

export async function buildTrackerAuthHeaders(params: {
  orgType: TrackerOrgType;
  orgId: string;
  authMode: TrackerAuthMode;
  credential: string;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}): Promise<Record<string, string>> {
  const orgId = params.orgId.trim();
  if (!orgId) {
    throw new EndpointError(
      503,
      "TRACKER_NOT_CONFIGURED",
      "Не задан ID организации Яндекс Трекера",
    );
  }
  const credential = params.credential.trim();
  if (!credential) {
    throw new EndpointError(
      503,
      "TRACKER_NOT_CONFIGURED",
      "Не настроен секретный ключ доступа к Яндекс Трекеру",
    );
  }

  const orgHeaderName =
    params.orgType === "yandex360" ? "X-Org-ID" : "X-Cloud-Org-ID";

  if (params.authMode === "oauth") {
    return {
      Authorization: `OAuth ${credential}`,
      [orgHeaderName]: orgId,
    };
  }

  const iamToken = await exchangeYandexIamToken(credential, {
    fetchImpl: params.fetchImpl,
    signal: params.signal,
  });
  return {
    Authorization: `Bearer ${iamToken}`,
    [orgHeaderName]: orgId,
  };
}
