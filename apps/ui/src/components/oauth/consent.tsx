"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, ShieldCheck } from "lucide-react";
import { Button } from "@asmblyr/quorum-kit/ui/button";
import { apiRequest } from "@/lib/api-request";
import { useUiCopy } from "@/lib/ui-copy";

const APPROVAL_DELAY_SECONDS = 2;

function callbackOriginLabel(redirectUri: string): string {
  try {
    const parsed = new URL(redirectUri);
    if (parsed.origin && parsed.origin !== "null") {
      return parsed.origin;
    }
    return parsed.host
      ? `${parsed.protocol}//${parsed.host}${parsed.pathname}`
      : `${parsed.protocol}${parsed.pathname}`;
  } catch {
    return redirectUri;
  }
}

export interface ConsentDetails {
  uid: string;
  userId: string;
  email: string;
  name: string;
  description: string;
  clientName?: string;
  isDynamicClient?: boolean;
  clientKind?: "dcr" | "cimd" | null;
  clientOrigin?: string | null;
  resourceUri?: string;
  redirectUri: string;
  scopes: string;
  allowRefreshTokens?: boolean;
  allowed: boolean;
  canReuseConsent: boolean;
  servicePermissions?: { scope: string; name: string }[];
}

export function OAuthConsent({ details }: { details: ConsentDetails }) {
  const copy = useUiCopy();

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [remainingSeconds, setRemainingSeconds] = useState(
    APPROVAL_DELAY_SECONDS,
  );
  const waitingForApproval = remainingSeconds > 0;

  useEffect(() => {
    if (remainingSeconds === 0) return;
    const timer = window.setTimeout(
      () => setRemainingSeconds(remainingSeconds - 1),
      1000,
    );
    return () => window.clearTimeout(timer);
  }, [remainingSeconds]);

  async function complete(approve: boolean) {
    if (busy) return;
    if (approve && (!details.allowed || waitingForApproval)) return;
    setBusy(true);
    setError("");
    try {
      const result = await apiRequest<{ redirectTo: string }>(
        `/oauth/complete/${details.uid}`,
        "POST",
        {
          approve,
          userId: details.userId,
          serviceScopes:
            details.servicePermissions?.map((permission) => permission.scope) ??
            [],
        },
      );
      window.location.assign(result.redirectTo);
    } catch (error) {
      setError(
        error instanceof Error ? error.message : copy("Не удалось продолжить"),
      );
      setBusy(false);
    }
  }
  const serviceScopes = details.servicePermissions?.length
    ? details.servicePermissions.map((permission) => permission.name)
    : details.scopes
        .split(" ")
        .filter(
          (scope) =>
            ![
              "openid",
              "profile",
              "email",
              "groups",
              "offline_access",
            ].includes(scope),
        );
  let approvalLabel = copy("Разрешить и войти");
  if (waitingForApproval)
    approvalLabel = copy("Разрешить ({{value0}})", {
      value0: remainingSeconds,
    });
  if (busy) approvalLabel = copy("Входим…");

  return (
    <main className="flex min-h-svh items-center justify-center bg-muted/30 p-6">
      <section className="w-full max-w-md space-y-6 rounded-2xl border bg-card p-7 shadow-sm">
        <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <ShieldCheck className="size-5" />
          Quorum
        </div>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {details.isDynamicClient
              ? copy("Подключить {{value0}} к {{value1}}", {
                  value0: details.clientName || copy("Внешний клиент"),
                  value1: details.name,
                })
              : `${copy("Войти в")} ${details.name}`}
          </h1>
          {details.description && (
            <p className="mt-2 text-sm text-muted-foreground">
              {details.description}
            </p>
          )}
          {details.isDynamicClient && (
            <dl className="mt-3 space-y-1.5 rounded-xl border bg-muted/40 p-3 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-muted-foreground">{copy("Клиент")}</dt>
                <dd className="text-right">
                  <span className="break-all font-medium">
                    {details.clientName || copy("Внешний клиент")}
                  </span>
                  {details.clientKind === "dcr" && (
                    <span className="block text-[11px] text-muted-foreground">
                      {copy("Непроверенное имя клиента (DCR)")}
                    </span>
                  )}
                </dd>
              </div>
              {details.clientKind === "cimd" && details.clientOrigin && (
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">
                    {copy("Источник клиента")}
                  </dt>
                  <dd className="break-all font-mono">
                    {details.clientOrigin}
                  </dd>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <dt className="text-muted-foreground">{copy("Ресурс")}</dt>
                <dd className="break-all font-medium">{details.name}</dd>
              </div>
              {details.resourceUri && (
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">URL</dt>
                  <dd className="break-all font-mono">{details.resourceUri}</dd>
                </div>
              )}
            </dl>
          )}
        </div>
        <div className="flex items-center justify-between gap-3 rounded-xl bg-muted/60 p-4">
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">
              {copy("Ваш аккаунт")}
            </p>
            <p className="mt-1 break-all font-medium">{details.email}</p>
          </div>
          <a
            href={`/login?reauth=1&next=${encodeURIComponent(`/oauth/interaction/${encodeURIComponent(details.uid)}`)}`}
            className="shrink-0 text-xs font-medium text-primary underline-offset-4 hover:underline"
          >
            {copy("Сменить аккаунт")}
          </a>
        </div>
        {details.allowed ? (
          <div className="space-y-3 text-sm">
            <p>
              {copy(
                "Приложение получит ваш ID, почту, имя и изображение профиля, если они заполнены.",
              )}
            </p>
            <p className="text-muted-foreground">
              {copy(
                "Это подтверждение личности. Доступ к коллекциям Quorum приложению не предоставляется.",
              )}
            </p>
            <p className="text-muted-foreground">
              {details.isDynamicClient
                ? copy(
                    "Доступ выдаётся этому клиенту для указанного ресурса. При каждом новом подключении потребуется подтверждение. Отозвать доступ можно в настройках профиля, на вкладке «Приложения».",
                  )
                : copy(
                    "Разрешение сохранится для следующих входов. Отозвать его можно в настройках профиля, на вкладке «Приложения».",
                  )}
            </p>
            {details.allowRefreshTokens && (
              <p className="text-muted-foreground">
                {copy(
                  "Приложение сможет автоматически обновлять сессию без повторного входа, пока действует разрешение.",
                )}
              </p>
            )}
            {serviceScopes.length > 0 && (
              <div>
                <p className="mb-2 font-medium">
                  {copy("Доступ внутри приложения")}
                </p>
                <ul className="space-y-1 text-xs text-muted-foreground">
                  {serviceScopes.map((scope) => (
                    <li
                      className="break-all"
                      key={scope}
                    >
                      {scope}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ) : (
          <p
            role="alert"
            className="text-sm"
          >
            {copy(
              "Вам пока не предоставлен доступ к этому приложению. Обратитесь к администратору.",
            )}
          </p>
        )}
        <p className="flex items-center gap-1 text-xs text-muted-foreground">
          <ArrowUpRight className="size-3 shrink-0" />
          <span className="break-all">
            {callbackOriginLabel(details.redirectUri)}
          </span>
        </p>
        {error && (
          <p
            role="alert"
            className="text-sm text-destructive"
          >
            {copy(error)}
          </p>
        )}
        <div className="flex gap-3">
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => complete(false)}
            className="flex-1"
          >
            {copy("Отмена")}
          </Button>
          {details.allowed && (
            <Button
              disabled={busy || waitingForApproval}
              onClick={() => complete(true)}
              className="flex-1"
            >
              {approvalLabel}
            </Button>
          )}
        </div>
      </section>
    </main>
  );
}
