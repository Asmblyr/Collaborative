"use client";

import { Input } from "@asmblyr/quorum-kit/ui/input";
import { Label } from "@asmblyr/quorum-kit/ui/label";
import { Textarea } from "@asmblyr/quorum-kit/ui/textarea";
import { Switch } from "@asmblyr/quorum-kit/ui/switch";
import { ApplicationAccess } from "./application-access";
import { ApplicationIntegration } from "./application-integration";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@asmblyr/quorum-kit/ui/select";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@asmblyr/quorum-kit/ui/tabs";
import type { ApplicationDraft, OAuthUser } from "./types";
import { useUiCopy } from "@/lib/ui-copy";

interface Props {
  readOnly?: boolean;
  draft: ApplicationDraft;
  onChange: (next: ApplicationDraft) => void;
  users: OAuthUser[];
  existing: boolean;
  portal: HTMLDialogElement | null;
  tab?: string;
  onTabChange?: (tab: string) => void;
}

export function ApplicationFields({
  readOnly = false,
  draft,
  onChange,
  users,
  existing,
  portal,
  tab,
  onTabChange,
}: Props) {
  const copy = useUiCopy();

  function change<K extends keyof ApplicationDraft>(
    key: K,
    value: ApplicationDraft[K],
  ) {
    onChange({ ...draft, [key]: value });
  }
  const allowEmptyRedirects =
    draft.allowDynamicClients && (!existing || draft.clientType === "public");
  return (
    <Tabs
      defaultValue={tab ? undefined : "general"}
      value={tab}
      onValueChange={onTabChange}
      className="space-y-5"
    >
      <TabsList>
        <TabsTrigger value="general">{copy("Приложение")}</TabsTrigger>
        <TabsTrigger value="access">{copy("Доступ")}</TabsTrigger>
        <TabsTrigger value="service">{copy("Интеграция")}</TabsTrigger>
      </TabsList>
      <TabsContent
        value="general"
        forceMount
        className="space-y-5 data-[state=inactive]:hidden"
      >
        <fieldset
          disabled={readOnly}
          className="space-y-5"
        >
          <div className="space-y-2">
            <Label htmlFor="oauth-name">{copy("Название")}</Label>
            <Input
              id="oauth-name"
              required
              maxLength={120}
              value={draft.name}
              onChange={(event) => change("name", event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="oauth-description">{copy("Описание")}</Label>
            <Input
              id="oauth-description"
              maxLength={1000}
              value={draft.description}
              onChange={(event) => change("description", event.target.value)}
              placeholder={copy("Покажем пользователю перед входом")}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="oauth-kind">{copy("Тип приложения")}</Label>
            <Select
              disabled={existing}
              value={draft.clientType}
              onValueChange={(value) => {
                const clientType = value as ApplicationDraft["clientType"];
                onChange({
                  ...draft,
                  clientType,
                  requirePkce:
                    clientType === "public" ? true : draft.requirePkce,
                });
              }}
            >
              <SelectTrigger
                id="oauth-kind"
                className="w-full"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent container={portal}>
                <SelectItem value="confidential">
                  {copy("Серверное · с секретом")}
                </SelectItem>
                <SelectItem value="public">
                  {copy("Публичное · без секрета, PKCE")}
                </SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              {copy(
                "Для LavinMQ и CLI-инструментов (например, kubelogin) выберите публичное. Для публичных приложений PKCE всегда обязателен.",
              )}
            </p>
          </div>
          {draft.clientType === "confidential" && (
            <div className="flex items-start justify-between gap-4 rounded-lg border p-4">
              <div className="space-y-1">
                <Label htmlFor="oauth-require-pkce">
                  {copy("Требовать PKCE")}
                </Label>
                <p className="text-xs text-muted-foreground">
                  {copy(
                    "Рекомендуется оставить включённым. Отключайте только для серверных клиентов без поддержки PKCE (например, OpenBao).",
                  )}
                </p>
              </div>
              <Switch
                id="oauth-require-pkce"
                checked={draft.requirePkce}
                onCheckedChange={(value) => change("requirePkce", value)}
              />
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="oauth-redirects">
              {allowEmptyRedirects
                ? copy("Адреса возврата (необязательно)")
                : copy("Адреса возврата")}
            </Label>
            <Textarea
              id="oauth-redirects"
              required={!allowEmptyRedirects}
              rows={3}
              value={draft.redirectUris.join("\n")}
              onChange={(event) =>
                change("redirectUris", event.target.value.split("\n"))
              }
              placeholder="https://service.example.com/oauth/callback"
            />
            <p className="text-xs text-muted-foreground">
              {allowEmptyRedirects
                ? copy(
                    "Оставьте пустым, если приложение используется только как внешний MCP-ресурс с динамическими клиентами. Для прямого OIDC-входа укажите по одному точному адресу на строку.",
                  )
                : copy(
                    "По одному точному адресу на строку. HTTP разрешён только для localhost.",
                  )}
            </p>
          </div>
          <div className="flex items-center justify-between rounded-lg border p-4">
            <div>
              <Label htmlFor="oauth-enabled">
                {copy("Приложение включено")}
              </Label>
              <p className="mt-1 text-xs text-muted-foreground">
                {copy("Отключение запрещает новые входы и обмен кодов.")}
              </p>
            </div>
            <Switch
              id="oauth-enabled"
              checked={draft.enabled}
              onCheckedChange={(value) => change("enabled", value)}
            />
          </div>
        </fieldset>
      </TabsContent>
      <TabsContent
        value="access"
        className="space-y-5"
      >
        <fieldset
          disabled={readOnly}
          className="space-y-5"
        >
          <div className="rounded-lg bg-muted/50 p-4 text-sm">
            <p className="font-medium">{copy("Единый профиль")}</p>
            <p className="mt-2 text-muted-foreground">
              {copy(
                "ID, почта, имя и изображение. Набор одинаков для всех приложений. Пароль и доступ к данным Quorum не передаются.",
              )}
            </p>
          </div>
          <div className="flex items-start justify-between gap-4 rounded-lg border p-4">
            <div className="space-y-2">
              <Label htmlFor="oauth-policy-managed">
                {copy("Управлять доступом через политики")}
              </Label>
              <p className="text-xs text-muted-foreground">
                {copy(
                  "Приложение появится в политиках. Вход и разрешения назначаются пользователям через их политики.",
                )}
              </p>
            </div>
            <Switch
              id="oauth-policy-managed"
              checked={draft.policyManaged}
              onCheckedChange={(value) => change("policyManaged", value)}
            />
          </div>
          {draft.policyManaged ? (
            <p className="rounded-lg bg-muted/50 p-3 text-xs leading-relaxed text-muted-foreground">
              {copy(
                "После сохранения назначьте приложение хотя бы одной политике. Без разрешения в политике вход закрыт, включая суперпользователей.",
              )}
            </p>
          ) : (
            <ApplicationAccess
              draft={draft}
              onChange={onChange}
              users={users}
              portal={portal}
            />
          )}
        </fieldset>
      </TabsContent>
      <TabsContent
        value="service"
        className="space-y-5"
      >
        <fieldset
          disabled={readOnly}
          className="space-y-5"
        >
          <ApplicationIntegration
            draft={draft}
            onChange={onChange}
            existing={existing}
            portal={portal}
          />
        </fieldset>
      </TabsContent>
    </Tabs>
  );
}
