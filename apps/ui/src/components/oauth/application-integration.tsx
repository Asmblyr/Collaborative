"use client";

import { useState } from "react";
import { Input } from "@asmblyr/quorum-kit/ui/input";
import { Label } from "@asmblyr/quorum-kit/ui/label";
import { Switch } from "@asmblyr/quorum-kit/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@asmblyr/quorum-kit/ui/select";
import { ApplicationPermissions } from "./application-permissions";
import type { ApplicationDraft } from "./types";
import { useUiCopy } from "@/lib/ui-copy";

const REFRESH_TTL_OPTIONS = [
  { value: 3600, label: "1 час" },
  { value: 28800, label: "8 часов" },
  { value: 43200, label: "12 часов" },
  { value: 86400, label: "24 часа" },
  { value: 604800, label: "7 дней" },
  { value: 2592000, label: "30 дней" },
] as const;

export function ApplicationIntegration({
  draft,
  onChange,
  existing = false,
  portal,
}: {
  draft: ApplicationDraft;
  onChange: (next: ApplicationDraft) => void;
  existing?: boolean;
  portal: HTMLDialogElement | null;
}) {
  const copy = useUiCopy();
  const [schemesText, setSchemesText] = useState(() =>
    draft.dynamicRedirectSchemes.join(", "),
  );

  function change<K extends keyof ApplicationDraft>(
    key: K,
    value: ApplicationDraft[K],
  ) {
    onChange({ ...draft, [key]: value });
  }

  function toggleDynamicClients(enabled: boolean) {
    const hasRedirects = draft.redirectUris.some((uri) => uri.trim());
    if (!enabled) {
      setSchemesText("");
    }
    onChange({
      ...draft,
      allowDynamicClients: enabled,
      dynamicRedirectSchemes: enabled ? draft.dynamicRedirectSchemes : [],
      ...(enabled && !existing && !hasRedirects
        ? { clientType: "public", requirePkce: true }
        : {}),
    });
  }

  function changeSchemesText(raw: string) {
    setSchemesText(raw);
    const parsed = raw
      .split(/[,\n]/)
      .map((scheme) => scheme.trim().toLowerCase())
      .filter(Boolean);
    change("dynamicRedirectSchemes", parsed);
  }

  const hasPresetTtl = REFRESH_TTL_OPTIONS.some(
    (option) => option.value === draft.refreshTokenTtl,
  );

  return (
    <>
      <div className="space-y-4 rounded-lg border p-4">
        <div className="space-y-1">
          <p className="text-sm font-medium">
            {copy("Внешний защищённый ресурс и MCP (RFC 8707)")}
          </p>
          <p className="text-xs text-muted-foreground">
            {copy(
              "Укажите канонический HTTPS URL внешнего MCP-сервера или API. Если поле Audience пустое, оно автоматически примет этот адрес.",
            )}
          </p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="oauth-resource-uri">
            {copy("URL защищённого ресурса (Resource URI)")}
          </Label>
          <Input
            id="oauth-resource-uri"
            maxLength={2048}
            value={draft.resourceUri}
            onChange={(event) => change("resourceUri", event.target.value)}
            placeholder="https://mcp.example.com/mcp"
          />
        </div>
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <Label htmlFor="oauth-dynamic-clients">
              {copy("Разрешить динамических клиентов (DCR и CIMD)")}
            </Label>
            <p className="text-xs text-muted-foreground">
              {copy(
                "Позволяет MCP-клиентам (Cursor, Claude Code, VS Code) регистрироваться через /oauth/register или Client ID Metadata Document и получать токены для этого ресурса. Loopback HTTP callback разрешён автоматически.",
              )}
            </p>
          </div>
          <Switch
            id="oauth-dynamic-clients"
            checked={draft.allowDynamicClients}
            onCheckedChange={toggleDynamicClients}
          />
        </div>
        {draft.allowDynamicClients && (
          <div className="space-y-2">
            <Label htmlFor="oauth-dynamic-schemes">
              {copy("Дополнительные URI-схемы IDE (необязательно)")}
            </Label>
            <Input
              id="oauth-dynamic-schemes"
              value={schemesText}
              onChange={(event) => changeSchemesText(event.target.value)}
              placeholder="cursor, vscode"
            />
            <p className="text-xs text-muted-foreground">
              {copy(
                "Через запятую. Разрешает custom scheme callback для настольных IDE (например, cursor, vscode). Внешние HTTPS-редиректы для динамических клиентов всегда запрещены.",
              )}
            </p>
          </div>
        )}
      </div>
      <p className="text-sm text-muted-foreground">
        {copy(
          "Для стандартного OIDC-входа (Kubernetes, Argo CD, OpenBao) оставьте аудиторию пустой. Укажите аудиторию, только если сервис проверяет JWT access token (например, LavinMQ).",
        )}
      </p>
      <div className="space-y-2">
        <Label htmlFor="oauth-audience">
          {copy("Аудитория токена (audience)")}
        </Label>
        <Input
          id="oauth-audience"
          maxLength={2048}
          value={draft.audience}
          onChange={(event) => change("audience", event.target.value)}
          placeholder={copy("Например, lavinmq")}
        />
      </div>
      <ApplicationPermissions
        draft={draft}
        onChange={onChange}
      />
      {draft.policyManaged && (
        <p className="rounded-lg bg-muted/50 p-3 text-xs leading-relaxed text-muted-foreground">
          {copy(
            "В режиме политик роли передаются в ID Token и /userinfo как claim groups. Если задана аудитория или URL ресурса, роли также добавляются в JWT access token как groups и resource_access → аудитория → roles.",
          )}
        </p>
      )}
      <div className="space-y-4 rounded-lg border p-4">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <Label htmlFor="oauth-refresh-tokens">
              {copy("Обновление сессии (refresh token)")}
            </Label>
            <p className="text-xs text-muted-foreground">
              {copy(
                "Разрешает приложению обновлять токены без повторного входа (для kubectl, Argo CD, Headlamp). При каждом обновлении права и политики перепроверяются.",
              )}
            </p>
          </div>
          <Switch
            id="oauth-refresh-tokens"
            checked={draft.allowRefreshTokens}
            onCheckedChange={(value) => change("allowRefreshTokens", value)}
          />
        </div>
        {draft.allowRefreshTokens && (
          <div className="space-y-2">
            <Label htmlFor="oauth-refresh-ttl">
              {copy("Срок действия refresh token")}
            </Label>
            <Select
              value={String(draft.refreshTokenTtl)}
              onValueChange={(value) =>
                change("refreshTokenTtl", Number(value))
              }
            >
              <SelectTrigger
                id="oauth-refresh-ttl"
                className="w-full"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent container={portal}>
                {REFRESH_TTL_OPTIONS.map((option) => (
                  <SelectItem
                    key={option.value}
                    value={String(option.value)}
                  >
                    {copy(option.label)}
                  </SelectItem>
                ))}
                {!hasPresetTtl && (
                  <SelectItem value={String(draft.refreshTokenTtl)}>
                    {copy("{{value0}} с", { value0: draft.refreshTokenTtl })}
                  </SelectItem>
                )}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>
      <p className="rounded-lg border p-4 text-xs leading-relaxed text-muted-foreground">
        {copy(
          "ID и access токены действуют 5 минут. Уже выданный JWT может приниматься сервисом до истечения этого срока; отзыв доступа или политики блокирует выпуск и обновление токенов.",
        )}
      </p>
    </>
  );
}
