"use client";

import * as React from "react";
import { cn } from "cn";
import { CheckIcon, CopyIcon } from "lucide-react";
import { Button } from "./button.js";
import { useTranslations } from "./i18n.js";

/** Copies text with the async Clipboard API and a legacy fallback. */
export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the legacy path (e.g. insecure context or denied permission).
  }
  if (typeof document === "undefined") return false;
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    area.remove();
  }
}

type ButtonProps = React.ComponentProps<typeof Button>;

function CopyButton({
  value,
  label,
  copiedLabel,
  showLabel = false,
  resetAfterMs = 1500,
  onCopied,
  className,
  variant = "ghost",
  size,
  children,
  ...props
}: Omit<ButtonProps, "value" | "onClick" | "asChild"> & {
  /** Text placed on the clipboard; a function is evaluated on click. */
  value: string | (() => string);
  /** Accessible label, defaults to "Copy". */
  label?: string;
  copiedLabel?: string;
  /** Render the label next to the icon instead of only for screen readers. */
  showLabel?: boolean;
  resetAfterMs?: number;
  onCopied?(value: string, ok: boolean): void;
}) {
  const { t } = useTranslations();
  const [copied, setCopied] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  React.useEffect(() => () => clearTimeout(timer.current), []);
  const idleLabel = label ?? t("common.copy", "Copy");
  const doneLabel = copiedLabel ?? t("common.copied", "Copied");
  const text = copied ? doneLabel : idleLabel;
  return (
    <Button
      type="button"
      variant={variant}
      size={size ?? (showLabel || children ? "sm" : "icon-sm")}
      data-slot="copy-button"
      data-copied={copied || undefined}
      aria-label={showLabel || children ? undefined : text}
      title={showLabel || children ? undefined : idleLabel}
      className={cn(
        copied && "text-[var(--status-ok-fg,currentColor)]",
        className,
      )}
      onClick={async () => {
        const resolved = typeof value === "function" ? value() : value;
        const ok = await copyToClipboard(resolved);
        onCopied?.(resolved, ok);
        if (!ok) return;
        setCopied(true);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setCopied(false), resetAfterMs);
      }}
      {...props}
    >
      {copied ? (
        <CheckIcon aria-hidden="true" />
      ) : (
        <CopyIcon aria-hidden="true" />
      )}
      {children ?? (showLabel ? <span>{text}</span> : null)}
      <span
        className="sr-only"
        aria-live="polite"
      >
        {copied ? doneLabel : ""}
      </span>
    </Button>
  );
}

export { CopyButton };
