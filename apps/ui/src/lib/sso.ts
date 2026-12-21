import { HttpError, readJsonResponse } from "./http-request";

export interface LoginProvider {
  id: string;
  label: string;
  driver: "openid" | "oauth2";
}

export interface LinkedIdentity {
  id: string;
  provider: string;
  label: string;
  available: boolean;
  createdAt: string;
}

export interface BrowserSsoStartRequest {
  intent: "login" | "link";
  next?: string;
}

export function ssoMessage(code: string | null | undefined): string | null {
  if (!code) return null;
  const messages: Record<string, string> = {
    SSO_LINKED:
      "Способ входа подключён. Теперь можно входить через этого провайдера.",
    SSO_NOT_LINKED:
      "Сначала войдите в свой аккаунт привычным способом и подключите провайдера в настройках → Безопасность.",
    SSO_IDENTITY_CONFLICT:
      "Этот аккаунт провайдера уже привязан. Сначала отключите прежнюю привязку.",
    SSO_LAST_IDENTITY: "Нельзя отключить последний доступный способ входа.",
    SSO_INVALID_FLOW:
      "Попытка входа истекла или открыта в другом браузере. Начните заново.",
    SSO_DENIED: "Вход отменён. Можно попробовать снова.",
    SSO_AUTH_FAILED:
      "Не удалось подтвердить вход у провайдера. Попробуйте снова.",
    SSO_PROVIDER_UNAVAILABLE:
      "Провайдер входа временно недоступен. Попробуйте позже.",
    SSO_WRONG_ORIGIN: "Откройте админку по адресу, указанному в AUTH_UI_URL.",
    SSO_UNKNOWN_PROVIDER: "Этот способ входа не настроен или отключён.",
  };
  return Object.hasOwn(messages, code)
    ? messages[code]
    : "Не удалось завершить вход. Начните заново.";
}

export function ssoProviderKey(value: string): boolean {
  return /^[a-z][a-z0-9_]{0,47}$/.test(value);
}

export function parseSsoAuthorizationUrl(value: unknown): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new Error("Invalid SSO authorization URL");
  }

  const target = new URL(value);
  if (target.protocol !== "https:" && target.protocol !== "http:") {
    throw new Error("Unsupported SSO authorization URL protocol");
  }

  return target.href;
}

export async function startBrowserSso(
  providerId: string,
  input: BrowserSsoStartRequest,
  fetcher: typeof fetch = fetch,
): Promise<string> {
  const payload =
    input.intent === "login" && input.next
      ? { intent: input.intent, next: input.next }
      : { intent: input.intent };

  // Use fetch in CORS mode so browsers always send the real Origin header
  // even when a prior OAuth redirect chain or document policy used no-referrer.
  const response = await fetcher(
    `/api/auth/browser/sso/${encodeURIComponent(providerId)}/start`,
    {
      method: "POST",
      mode: "cors",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    },
  );

  const body = await readJsonResponse<{ data?: { url?: unknown } }>(response);
  return parseSsoAuthorizationUrl(body.data?.url);
}

export function ssoStartErrorMessage(error: unknown): string {
  if (error instanceof HttpError) {
    if (error.status === 401) {
      return "Сессия истекла. Войдите снова.";
    }

    if (error.status === 404) {
      return ssoMessage("SSO_UNKNOWN_PROVIDER")!;
    }

    if (error.code) {
      return ssoMessage(error.code)!;
    }

    return ssoMessage("SSO_PROVIDER_UNAVAILABLE")!;
  }

  if (error instanceof TypeError) {
    return "Не удалось связаться с сервером";
  }

  return ssoMessage("SSO_PROVIDER_UNAVAILABLE")!;
}
