"use client";

import * as React from "react";
import { cn } from "cn";
import { Portal as PortalPrimitive } from "radix-ui";
import {
  CircleAlertIcon,
  CircleCheckIcon,
  InfoIcon,
  TriangleAlertIcon,
  XIcon,
} from "lucide-react";
import { usePortalContainer } from "./portal-container.js";
import { buttonVariants } from "./button.js";
import { useTranslations } from "./i18n.js";

export type ToastTone = "neutral" | "ok" | "warn" | "crit" | "info";

export interface ToastOptions {
  /** Reusing an id replaces the visible toast with the same id. */
  id?: string;
  title?: React.ReactNode;
  description?: React.ReactNode;
  tone?: ToastTone;
  /** Auto-dismiss delay; 0 keeps the toast until dismissed. Defaults to 5000. */
  durationMs?: number;
  action?: { label: string; onClick(): void };
}

export interface ToastRecord extends ToastOptions {
  id: string;
  tone: ToastTone;
}

export interface ToastApi {
  /** Shows a toast and returns its id. A string is used as the title. */
  toast(input: string | ToastOptions): string;
  /** Dismisses one toast, or all toasts without an id. */
  dismiss(id?: string): void;
}

/** Lets a host render toasts with its own notification system. */
export interface ToastBridge {
  show(toast: ToastRecord): void;
  dismiss(id?: string): void;
}

/** Window event dispatched by `useToast()` outside a provider. Hosts may listen and `preventDefault()`. */
export const TOAST_EVENT = "asmblyr:plugin-toast";
export const TOAST_DISMISS_EVENT = "asmblyr:plugin-toast-dismiss";

const DEFAULT_DURATION_MS = 5000;
let sequence = 0;

function toRecord(input: string | ToastOptions): ToastRecord {
  const options = typeof input === "string" ? { title: input } : input;
  return {
    ...options,
    id: options.id ?? `toast-${Date.now().toString(36)}-${++sequence}`,
    tone: options.tone ?? "neutral",
  };
}

const plainText = (value: React.ReactNode) =>
  typeof value === "string" || typeof value === "number" ? String(value) : "";

const fallbackApi: ToastApi = {
  toast(input) {
    const record = toRecord(input);
    if (typeof window === "undefined") return record.id;
    const event = new CustomEvent<ToastRecord>(TOAST_EVENT, {
      detail: record,
      cancelable: true,
    });
    const unhandled = window.dispatchEvent(event);
    if (unhandled) {
      const text = [plainText(record.title), plainText(record.description)]
        .filter(Boolean)
        .join(": ");
      (record.tone === "crit" ? console.error : console.info)(
        `[toast] ${text}`,
      );
    }
    return record.id;
  },
  dismiss(id) {
    if (typeof window === "undefined") return;
    window.dispatchEvent(
      new CustomEvent<{ id?: string }>(TOAST_DISMISS_EVENT, { detail: { id } }),
    );
  },
};

const ToastContext = React.createContext<ToastApi | null>(null);

export interface ToastProviderProps {
  children?: React.ReactNode;
  /** Forward toasts to the host instead of rendering the built-in viewport. */
  bridge?: ToastBridge;
  /** Maximum visible toasts; older ones are dropped. Defaults to 4. */
  max?: number;
}

function ToastProvider({ children, bridge, max = 4 }: ToastProviderProps) {
  const [toasts, setToasts] = React.useState<readonly ToastRecord[]>([]);
  const timers = React.useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const bridgeRef = React.useRef(bridge);
  bridgeRef.current = bridge;

  const dismiss = React.useCallback((id?: string) => {
    if (bridgeRef.current) {
      bridgeRef.current.dismiss(id);
      return;
    }
    const ids = id === undefined ? [...timers.current.keys()] : [id];
    for (const key of ids) {
      clearTimeout(timers.current.get(key));
      timers.current.delete(key);
    }
    setToasts((current) =>
      id === undefined ? [] : current.filter((toast) => toast.id !== id),
    );
  }, []);

  const toast = React.useCallback(
    (input: string | ToastOptions) => {
      const record = toRecord(input);
      if (bridgeRef.current) {
        bridgeRef.current.show(record);
        return record.id;
      }
      clearTimeout(timers.current.get(record.id));
      timers.current.delete(record.id);
      const duration = record.durationMs ?? DEFAULT_DURATION_MS;
      if (duration > 0) {
        timers.current.set(
          record.id,
          setTimeout(() => dismiss(record.id), duration),
        );
      }
      setToasts((current) =>
        [...current.filter((entry) => entry.id !== record.id), record].slice(
          -Math.max(1, max),
        ),
      );
      return record.id;
    },
    [dismiss, max],
  );

  React.useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const timer of pending.values()) clearTimeout(timer);
      pending.clear();
    };
  }, []);

  const api = React.useMemo<ToastApi>(
    () => ({ toast, dismiss }),
    [toast, dismiss],
  );
  return (
    <ToastContext.Provider value={api}>
      {children}
      {bridge ? null : (
        <ToastViewport
          toasts={toasts}
          onDismiss={dismiss}
        />
      )}
    </ToastContext.Provider>
  );
}

const toneIcons: Record<
  ToastTone,
  React.ComponentType<{ className?: string }> | null
> = {
  neutral: null,
  ok: CircleCheckIcon,
  warn: TriangleAlertIcon,
  crit: CircleAlertIcon,
  info: InfoIcon,
};

const toneIconClasses: Record<ToastTone, string> = {
  neutral: "text-muted-foreground",
  ok: "text-[var(--status-ok-fg,var(--status-ok,oklch(0.6_0.15_150)))]",
  warn: "text-[var(--status-warn-fg,var(--status-warn,oklch(0.72_0.16_65)))]",
  crit: "text-[var(--status-crit-fg,var(--status-crit,oklch(0.6_0.2_25)))]",
  info: "text-[var(--status-info-fg,var(--status-info,oklch(0.6_0.15_245)))]",
};

const toneAccentClasses: Record<ToastTone, string> = {
  neutral: "before:bg-border",
  ok: "before:bg-[var(--status-ok,oklch(0.6_0.15_150))]",
  warn: "before:bg-[var(--status-warn,oklch(0.72_0.16_65))]",
  crit: "before:bg-[var(--status-crit,oklch(0.6_0.2_25))]",
  info: "before:bg-[var(--status-info,oklch(0.6_0.15_245))]",
};

function ToastViewport({
  toasts,
  onDismiss,
}: {
  toasts: readonly ToastRecord[];
  onDismiss(id: string): void;
}) {
  const container = usePortalContainer();
  const { t } = useTranslations();
  // Radix Portal renders after mount, so SSR output stays empty.
  return (
    <PortalPrimitive.Root
      asChild
      container={container ?? undefined}
    >
      <section
        data-slot="toast-viewport"
        aria-label={t("common.notifications", "Notifications")}
        className="pointer-events-none fixed right-4 bottom-[calc(1rem+var(--host-fab-safe-area,0px))] z-[100] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2"
      >
        {toasts.map((toast) => {
          const Icon = toneIcons[toast.tone];
          return (
            <div
              key={toast.id}
              data-slot="toast"
              data-tone={toast.tone}
              role={toast.tone === "crit" ? "alert" : "status"}
              aria-live={toast.tone === "crit" ? "assertive" : "polite"}
              className={cn(
                "pointer-events-auto relative flex items-start gap-3 overflow-hidden rounded-xl bg-popover py-3 pr-2 pl-4 text-sm text-popover-foreground shadow-lg ring-1 ring-foreground/10 duration-200 animate-in fade-in-0 slide-in-from-bottom-2 before:absolute before:inset-y-0 before:left-0 before:w-1",
                toneAccentClasses[toast.tone],
              )}
            >
              {Icon ? (
                <Icon
                  className={cn(
                    "mt-0.5 size-4 shrink-0",
                    toneIconClasses[toast.tone],
                  )}
                />
              ) : null}
              <div className="min-w-0 flex-1">
                {toast.title ? (
                  <div className="font-medium break-words">{toast.title}</div>
                ) : null}
                {toast.description ? (
                  <div className="mt-0.5 break-words text-muted-foreground">
                    {toast.description}
                  </div>
                ) : null}
                {toast.action ? (
                  <button
                    type="button"
                    className={cn(
                      buttonVariants({ variant: "outline", size: "xs" }),
                      "mt-2",
                    )}
                    onClick={() => {
                      toast.action?.onClick();
                      onDismiss(toast.id);
                    }}
                  >
                    {toast.action.label}
                  </button>
                ) : null}
              </div>
              <button
                type="button"
                className={buttonVariants({
                  variant: "ghost",
                  size: "icon-xs",
                })}
                aria-label={t("common.dismiss", "Dismiss")}
                onClick={() => onDismiss(toast.id)}
              >
                <XIcon aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </section>
    </PortalPrimitive.Root>
  );
}

/** Non-blocking notifications. Works outside a provider via a window event bridge. */
function useToast(): ToastApi {
  return React.useContext(ToastContext) ?? fallbackApi;
}

export { ToastProvider, useToast };
