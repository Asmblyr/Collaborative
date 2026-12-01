"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentType,
} from "react";
import type { PluginPageProps } from "@asmblyr-collaborative/kit/ui";
import type { PluginPreparedAction } from "@asmblyr-collaborative/contracts";
import { Button } from "@asmblyr-collaborative/kit/ui/button";
import { loadPreparedAction } from "./action-client";
import {
  clearPluginPageState,
  reportPluginPageState,
  type PluginPageState,
} from "./page-state";
import { useUiCopy } from "@/lib/ui-copy";

export function PreparedPluginPage({
  namespace,
  pageId,
  draftId,
  component: View,
  request,
}: {
  namespace: string;
  pageId: string;
  draftId: string | null;
  component: ComponentType<PluginPageProps>;
  request: PluginPageProps["request"];
}) {
  const copy = useUiCopy();

  const [prepared, setPrepared] = useState<PluginPreparedAction>();
  const [candidate, setCandidate] = useState<PluginPreparedAction>();
  const [error, setError] = useState("");
  const [resolved, setResolved] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [started, setStarted] = useState(!draftId);
  const [busy, setBusy] = useState(false);
  const state = useRef<PluginPageState>({ dirty: false, busy: false });
  const [key] = useState(() => Symbol("plugin-page"));
  const report = useCallback(
    (next: PluginPageState) => {
      state.current = next;
      setBusy(next.busy);
      reportPluginPageState(key, next);
    },
    [key],
  );
  useEffect(() => () => clearPluginPageState(key), [key]);
  useEffect(() => {
    if (!draftId) return;
    const controller = new AbortController();
    void loadPreparedAction(namespace, draftId, controller.signal, copy)
      .then((draft) => {
        if (controller.signal.aborted) return;
        if (draft.namespace !== namespace || draft.pageId !== pageId)
          throw new Error(copy("Эта форма предназначена для другой страницы."));
        if (state.current.dirty || state.current.busy) setCandidate(draft);
        else setPrepared(draft);
        setStarted(true);
        setError("");
        setResolved(draftId);
      })
      .catch((failure: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          failure instanceof Error
            ? failure.message
            : copy("Не удалось открыть подготовленную форму."),
        );
        setResolved(draftId);
      });
    return () => controller.abort();
  }, [namespace, pageId, draftId, retry, copy]);
  useEffect(() => {
    const unload = (event: BeforeUnloadEvent) => {
      if (state.current.dirty || state.current.busy) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", unload);
    return () => window.removeEventListener("beforeunload", unload);
  }, []);

  const waiting = draftId && resolved !== draftId;
  return (
    <div className="flex min-h-0 w-full flex-1 flex-col gap-4">
      {waiting && (
        <p
          role="status"
          className="text-sm text-muted-foreground"
        >
          {copy("Открываем подготовленную форму…")}
        </p>
      )}
      {error && (
        <div
          role="alert"
          className="space-y-3 rounded-xl border p-4"
        >
          <p className="text-sm text-destructive">{copy(error)}</p>
          <Button
            variant="outline"
            onClick={() => setRetry((value) => value + 1)}
          >
            {copy("Повторить")}
          </Button>
        </div>
      )}
      {candidate && (
        <div className="space-y-3 rounded-xl border p-4">
          <p className="text-sm">
            {copy(
              "Есть новый подготовленный расчёт. Открыть его вместо ваших текущих значений?",
            )}
          </p>
          <div className="flex gap-2">
            <Button
              disabled={busy}
              onClick={() => {
                if (state.current.busy) return;
                setPrepared(candidate);
                setCandidate(undefined);
              }}
            >
              {copy("Открыть новый расчёт")}
            </Button>
            <Button
              variant="outline"
              onClick={() => setCandidate(undefined)}
            >
              {copy("Оставить текущий")}
            </Button>
          </div>
        </div>
      )}
      {(started || !draftId) && (
        <View
          key={prepared?.draftId ?? "empty"}
          request={request}
          preparedAction={prepared}
          onStateChange={report}
        />
      )}
    </div>
  );
}
