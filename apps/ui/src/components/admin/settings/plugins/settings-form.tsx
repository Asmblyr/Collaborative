"use client";

import { useState } from "react";
import type { PluginSettingsSnapshot } from "@asmblyr-collaborative/contracts";
import { Button } from "@asmblyr-collaborative/kit/ui/button";
import { SettingInput } from "./setting-input";
import { useEditorState } from "@/components/ui/editor-lifecycle";
import { usePluginTranslations } from "@asmblyr-collaborative/kit/ui/i18n";
import { apiRequest } from "@/lib/api-request";
import {
  classifyRequestError,
  localizedRequestError,
} from "@/lib/http-request";
import { useUiCopy } from "@/lib/ui-copy";

export function PluginSettingsForm({
  readOnly = false,
  initial,
  onChange,
}: {
  readOnly?: boolean;
  initial: PluginSettingsSnapshot;
  onChange: (settings: PluginSettingsSnapshot) => void;
}) {
  const copy = useUiCopy();

  const { t } = usePluginTranslations(initial.namespace);
  const [saved, setSaved] = useState(initial);
  const [values, setValues] = useState(initial.values);
  const [secretDrafts, setSecretDrafts] = useState<
    Record<string, string | null | undefined>
  >({});
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [conflict, setConflict] = useState(false);
  const dirtySecrets = Object.values(secretDrafts).some(
    (entry) => entry !== undefined,
  );
  const dirty =
    Object.keys(values).some((key) => values[key] !== saved.values[key]) ||
    dirtySecrets;
  useEditorState(dirty, pending);
  const path = `/api/settings/plugins/${encodeURIComponent(initial.namespace)}`;

  async function request(method: "GET" | "PUT") {
    if (method === "PUT" && readOnly) {
      return;
    }
    setPending(true);
    setError("");
    setMessage("");
    try {
      const secretsPayload = Object.fromEntries(
        Object.entries(secretDrafts).filter(([, entry]) => entry !== undefined),
      );
      const snapshot = await apiRequest<PluginSettingsSnapshot>(
        path,
        method,
        method === "PUT"
          ? {
              values,
              ...(Object.keys(secretsPayload).length
                ? { secrets: secretsPayload }
                : {}),
              revision: saved.revision,
            }
          : undefined,
      );
      setSaved(snapshot);
      setValues(snapshot.values);
      setSecretDrafts({});
      setConflict(false);
      onChange(snapshot);
      setMessage(
        method === "PUT"
          ? copy("Настройки сохранены. Изменения действуют в новых запросах.")
          : copy("Загружена текущая версия настроек."),
      );
    } catch (cause) {
      const classified = classifyRequestError(cause);
      if (classified.kind === "conflict") {
        setConflict(true);
      }
      setError(
        localizedRequestError(cause, copy, "Не удалось сохранить настройки"),
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      className="space-y-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (!readOnly && !pending && !conflict && dirty) {
          void request("PUT");
        }
      }}
    >
      <fieldset
        disabled={pending || readOnly}
        className="space-y-5"
      >
        {Object.entries(saved.definition.fields).map(([name, field]) => {
          const id = `${initial.namespace}-${name}`;
          return (
            <div
              key={name}
              className={
                field.type === "boolean"
                  ? "flex items-start justify-between gap-5 sm:max-w-md"
                  : "grid gap-2 sm:max-w-md"
              }
            >
              <div className="space-y-1">
                <label
                  htmlFor={id}
                  className="text-sm font-medium"
                >
                  {t(`settings.${name}.label`, field.label)}
                </label>
                {field.description && (
                  <p
                    id={`${id}-description`}
                    className="text-xs leading-5 text-muted-foreground"
                  >
                    {t(`settings.${name}.description`, field.description)}
                  </p>
                )}
              </div>
              <SettingInput
                id={id}
                namespace={initial.namespace}
                name={name}
                field={field}
                value={values[name]}
                secretConfigured={Boolean(saved.secrets?.[name])}
                secretDraft={secretDrafts[name]}
                onChange={(value) => {
                  setValues((current) => ({ ...current, [name]: value }));
                  setMessage("");
                }}
                onSecretChange={(next) => {
                  setSecretDrafts((current) => ({ ...current, [name]: next }));
                  setMessage("");
                }}
              />
            </div>
          );
        })}
      </fieldset>
      {error && (
        <p
          role="alert"
          className="text-sm text-destructive"
        >
          {error}
        </p>
      )}
      {message && (
        <p
          role="status"
          className="text-sm text-muted-foreground"
        >
          {message}
        </p>
      )}
      {!readOnly && (
        <div className="flex flex-wrap gap-2 border-t pt-4">
          <Button
            type="submit"
            disabled={pending || !dirty || conflict}
          >
            {pending ? copy("Сохранение…") : copy("Сохранить")}
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={pending || !dirty}
            onClick={() => {
              setValues(saved.values);
              setSecretDrafts({});
              setError("");
              setMessage("");
            }}
          >
            {copy("Отменить изменения")}
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={pending || readOnly}
            onClick={() => {
              setValues(
                Object.fromEntries(
                  Object.entries(saved.definition.fields)
                    .filter(([, field]) => field.type !== "secret")
                    .map(([key, field]) => [
                      key,
                      (field as Exclude<typeof field, { type: "secret" }>)
                        .default,
                    ]),
                ),
              );
              setSecretDrafts({});
              setMessage("");
            }}
          >
            {copy("По умолчанию")}
          </Button>
          {conflict && (
            <Button
              type="button"
              variant="outline"
              disabled={pending || readOnly}
              onClick={() => void request("GET")}
            >
              {copy("Загрузить актуальные и заменить черновик")}
            </Button>
          )}
        </div>
      )}
    </form>
  );
}
