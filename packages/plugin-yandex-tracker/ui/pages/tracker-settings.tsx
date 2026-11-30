"use client";

import { useEffect, useState } from "react";
import type { PluginSettingsSnapshot } from "@asmblyr-collaborative/contracts";
import { Badge } from "@asmblyr-collaborative/kit/ui/badge";
import { Button } from "@asmblyr-collaborative/kit/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@asmblyr-collaborative/kit/ui/card";
import { Input } from "@asmblyr-collaborative/kit/ui/input";
import { Label } from "@asmblyr-collaborative/kit/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@asmblyr-collaborative/kit/ui/select";
import { Textarea } from "@asmblyr-collaborative/kit/ui/textarea";
import type {
  RemoteTrackerQueue,
  TrackerAuthMode,
  TrackerConnectionTestResult,
  TrackerOrgType,
  TrackerQueueRule,
} from "../../shared/types.ts";
import {
  fetchCollaborativePolicies,
  fetchRemoteTrackerQueues,
  fetchTrackerSettings,
  runTrackerConnectionTest,
  saveTrackerSettings,
  type CollaborativePolicyOption,
} from "../api/tracker.ts";
import { QueueRuleCard } from "../components/queue-rule-card.tsx";

function parseRulesSafe(raw: unknown): TrackerQueueRule[] {
  if (typeof raw !== "string") {
    return [];
  }
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TrackerQueueRule[]) : [];
  } catch {
    return [];
  }
}

export function TrackerSettingsPage() {
  const [snapshot, setSnapshot] = useState<PluginSettingsSnapshot | null>(null);
  const [policies, setPolicies] = useState<CollaborativePolicyOption[]>([]);
  const [orgType, setOrgType] = useState<TrackerOrgType>("cloud");
  const [orgId, setOrgId] = useState("");
  const [authMode, setAuthMode] =
    useState<TrackerAuthMode>("yc_service_account");
  const [defaultTag, setDefaultTag] = useState("collaborative");
  const [credentialDraft, setCredentialDraft] = useState("");
  const [clearCredential, setClearCredential] = useState(false);
  const [rules, setRules] = useState<TrackerQueueRule[]>([]);
  const [manualQueueKey, setManualQueueKey] = useState("");
  const [remoteQueues, setRemoteQueues] = useState<RemoteTrackerQueue[]>([]);
  const [testResult, setTestResult] =
    useState<TrackerConnectionTestResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void Promise.all([fetchTrackerSettings(), fetchCollaborativePolicies()])
      .then(([settings, policyList]) => {
        if (!active) return;
        setSnapshot(settings);
        setPolicies(policyList);
        setOrgType(
          settings.values.orgType === "yandex360" ? "yandex360" : "cloud",
        );
        setOrgId(String(settings.values.orgId ?? ""));
        setAuthMode(
          settings.values.authMode === "oauth" ? "oauth" : "yc_service_account",
        );
        setDefaultTag(String(settings.values.defaultTag ?? "collaborative"));
        setRules(parseRulesSafe(settings.values.queueRules));
      })
      .catch((reason) => {
        if (!active) return;
        setErrorMessage(
          reason instanceof Error
            ? reason.message
            : "Не удалось загрузить настройки Яндекс Трекера",
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleSave() {
    if (!snapshot || saving) return;
    setSaving(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const secrets: Record<string, string | null> = {};
      if (clearCredential) {
        secrets.credentials = null;
      } else if (credentialDraft.trim()) {
        secrets.credentials = credentialDraft.trim();
      }
      const saved = await saveTrackerSettings({
        values: {
          orgType,
          orgId: orgId.trim(),
          authMode,
          defaultTag: defaultTag.trim() || "collaborative",
          queueRules: JSON.stringify(rules),
        },
        ...(Object.keys(secrets).length ? { secrets } : {}),
        revision: snapshot.revision,
      });
      setSnapshot(saved);
      setCredentialDraft("");
      setClearCredential(false);
      setStatusMessage("Настройки Яндекс Трекера сохранены.");
    } catch (reason) {
      setErrorMessage(
        reason instanceof Error
          ? reason.message
          : "Не удалось сохранить настройки",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleTestAndLoadQueues() {
    if (testing) return;
    setTesting(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const [result, queues] = await Promise.all([
        runTrackerConnectionTest(),
        fetchRemoteTrackerQueues(),
      ]);
      setTestResult(result);
      setRemoteQueues(queues);
      setStatusMessage("Подключение к Яндекс Трекеру успешно проверено.");
    } catch (reason) {
      setTestResult(null);
      setErrorMessage(
        reason instanceof Error
          ? reason.message
          : "Не удалось подключиться к Яндекс Трекеру",
      );
    } finally {
      setTesting(false);
    }
  }

  function addQueueRule(queueKey: string, remote?: RemoteTrackerQueue) {
    const normalized = queueKey.trim().toUpperCase();
    if (!normalized || rules.some((entry) => entry.queueKey === normalized)) {
      return;
    }
    setRules((current) => [
      ...current,
      {
        queueKey: normalized,
        displayName: remote?.name || normalized,
        enabled: true,
        readScope: "own_only",
        readPolicyIds: [],
        createPolicyIds: [],
        excludeTags: ["confidential", "private"],
        allowMcpRead: true,
        allowPluginCreate: true,
        allowedCustomFields: [],
        defaultIssueType: remote?.defaultType || undefined,
        defaultPriority: remote?.defaultPriority || undefined,
        appendActorFooter: true,
      },
    ]);
    setManualQueueKey("");
  }

  async function handleKeyFileUpload(file: File | null) {
    if (!file) return;
    const text = await file.text();
    setCredentialDraft(text);
    setClearCredential(false);
  }

  if (loading) {
    return (
      <div className="p-6 text-sm text-muted-foreground">
        Загрузка настроек Яндекс Трекера…
      </div>
    );
  }

  const secretConfigured = Boolean(snapshot?.secrets?.credentials);
  const existingKeys = new Set(rules.map((entry) => entry.queueKey));
  const availableRemote = remoteQueues.filter(
    (entry) => !existingKeys.has(entry.key),
  );

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">
            Яндекс Трекер
          </h1>
          <p className="text-sm text-muted-foreground">
            Настройка сервисного ключа, allowlist очередей и прав доступа
            политик Collaborative. MCP и AI-ассистент работают строго в режиме
            чтения.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={testing || !secretConfigured}
            onClick={() => void handleTestAndLoadQueues()}
          >
            {testing
              ? "Проверка…"
              : "Проверить подключение и загрузить очереди"}
          </Button>
          <Button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
          >
            {saving ? "Сохранение…" : "Сохранить"}
          </Button>
        </div>
      </div>

      {statusMessage && (
        <p
          role="status"
          className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300"
        >
          {statusMessage}
        </p>
      )}
      {errorMessage && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive"
        >
          {errorMessage}
        </p>
      )}
      {testResult?.warning && (
        <div
          role="alert"
          className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-200"
        >
          {testResult.warning}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Подключение и секрет</CardTitle>
          <CardDescription>
            Секрет шифруется в Core (AES / Yandex KMS) и никогда не возвращается
            в браузер. Сначала сохраните ключ и ID организации, затем нажмите
            проверку подключения.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Тип организации</Label>
              <Select
                value={orgType}
                onValueChange={(value) => setOrgType(value as TrackerOrgType)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="cloud">
                    Yandex Cloud (X-Cloud-Org-ID)
                  </SelectItem>
                  <SelectItem value="yandex360">
                    Яндекс 360 (X-Org-ID)
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>ID организации</Label>
              <Input
                placeholder="bpf..."
                value={orgId}
                onChange={(event) => setOrgId(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Способ авторизации</Label>
              <Select
                value={authMode}
                onValueChange={(value) => setAuthMode(value as TrackerAuthMode)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="yc_service_account">
                    Yandex Cloud JSON-ключ (IAM)
                  </SelectItem>
                  <SelectItem value="oauth">OAuth-токен</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Label>Ключ доступа (секрет)</Label>
                <Badge
                  variant={
                    secretConfigured && !clearCredential
                      ? "default"
                      : "secondary"
                  }
                >
                  {clearCredential
                    ? "Будет удалён"
                    : secretConfigured
                      ? "Сохранён"
                      : "Не задан"}
                </Badge>
              </div>
              <div className="flex items-center gap-2">
                {authMode === "yc_service_account" && (
                  <label className="cursor-pointer text-xs text-primary underline">
                    Загрузить key.json
                    <input
                      type="file"
                      accept=".json,application/json"
                      className="hidden"
                      onChange={(event) =>
                        void handleKeyFileUpload(
                          event.target.files?.[0] ?? null,
                        )
                      }
                    />
                  </label>
                )}
                {secretConfigured && !clearCredential && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-6 px-2 text-xs text-destructive"
                    onClick={() => {
                      setClearCredential(true);
                      setCredentialDraft("");
                    }}
                  >
                    Удалить ключ
                  </Button>
                )}
              </div>
            </div>
            <Textarea
              rows={4}
              className="font-mono text-xs"
              placeholder={
                authMode === "yc_service_account"
                  ? '{"id":"...","service_account_id":"...","private_key":"-----BEGIN PRIVATE KEY-----..."}'
                  : "y0_AgAAAA..."
              }
              value={credentialDraft}
              onChange={(event) => {
                setCredentialDraft(event.target.value);
                setClearCredential(false);
              }}
            />
          </div>

          <div className="max-w-xs space-y-1.5">
            <Label>Системный тег создаваемых задач</Label>
            <Input
              value={defaultTag}
              onChange={(event) => setDefaultTag(event.target.value)}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Allowlist очередей и права ({rules.length})
          </CardTitle>
          <CardDescription>
            По умолчанию доступ закрыт ко всем очередям (включая superuser).
            Добавьте только разрешённые очереди и назначьте политики.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              className="max-w-xs uppercase"
              placeholder="Ключ очереди, напр. DEV"
              value={manualQueueKey}
              onChange={(event) => setManualQueueKey(event.target.value)}
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => addQueueRule(manualQueueKey)}
            >
              Добавить очередь
            </Button>
          </div>

          {availableRemote.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 rounded-lg border bg-muted/20 p-3">
              <span className="mr-1 text-xs text-muted-foreground">
                Из Трекера:
              </span>
              {availableRemote.slice(0, 30).map((remote) => (
                <Button
                  key={remote.key}
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="h-7 text-xs"
                  onClick={() => addQueueRule(remote.key, remote)}
                >
                  + {remote.key} ({remote.name})
                </Button>
              ))}
            </div>
          )}

          {rules.length === 0 ? (
            <p className="py-4 text-center text-xs text-muted-foreground">
              Ни одна очередь ещё не прокинута.
            </p>
          ) : (
            <div className="space-y-3">
              {rules.map((rule, index) => (
                <QueueRuleCard
                  key={rule.queueKey}
                  rule={rule}
                  policies={policies}
                  onChange={(next) =>
                    setRules((current) =>
                      current.map((item, i) => (i === index ? next : item)),
                    )
                  }
                  onRemove={() =>
                    setRules((current) => current.filter((_, i) => i !== index))
                  }
                />
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
