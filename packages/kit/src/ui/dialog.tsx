"use client";

import * as React from "react";
import { cn } from "cn";
import {
  AlertDialog as AlertDialogPrimitive,
  Dialog as DialogPrimitive,
} from "radix-ui";
import { XIcon } from "lucide-react";
import { usePortalContainer } from "./portal-container.js";
import { buttonVariants } from "./button.js";
import { useTranslations } from "./i18n.js";

const overlayClassName =
  "fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0";
const contentClassName =
  "fixed top-1/2 left-1/2 z-50 grid max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 overflow-y-auto rounded-xl bg-popover p-5 text-sm text-popover-foreground shadow-lg ring-1 ring-foreground/10 duration-150 outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95";

/* ---------------------------------- Dialog --------------------------------- */

function Dialog(props: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return (
    <DialogPrimitive.Root
      data-slot="dialog"
      {...props}
    />
  );
}

function DialogTrigger(
  props: React.ComponentProps<typeof DialogPrimitive.Trigger>,
) {
  return (
    <DialogPrimitive.Trigger
      data-slot="dialog-trigger"
      {...props}
    />
  );
}

function DialogClose(
  props: React.ComponentProps<typeof DialogPrimitive.Close>,
) {
  return (
    <DialogPrimitive.Close
      data-slot="dialog-close"
      {...props}
    />
  );
}

function DialogPortal({
  container,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  const inherited = usePortalContainer();
  return (
    <DialogPrimitive.Portal
      data-slot="dialog-portal"
      container={container ?? inherited ?? undefined}
      {...props}
    />
  );
}

function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      data-slot="dialog-overlay"
      className={cn(overlayClassName, className)}
      {...props}
    />
  );
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  container,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  showCloseButton?: boolean;
  container?: HTMLElement | null;
}) {
  const { t } = useTranslations();
  return (
    <DialogPortal container={container}>
      <DialogOverlay />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        className={cn(contentClassName, className)}
        {...props}
      >
        {children}
        {showCloseButton ? (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            className={cn(
              buttonVariants({ variant: "ghost", size: "icon-sm" }),
              "absolute top-3 right-3",
            )}
          >
            <XIcon aria-hidden="true" />
            <span className="sr-only">{t("common.close", "Close")}</span>
          </DialogPrimitive.Close>
        ) : null}
      </DialogPrimitive.Content>
    </DialogPortal>
  );
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-1.5 pr-8 text-left", className)}
      {...props}
    />
  );
}

function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "flex flex-col-reverse gap-2 sm:flex-row sm:justify-end",
        className,
      )}
      {...props}
    />
  );
}

function DialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("text-base leading-snug font-medium", className)}
      {...props}
    />
  );
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

/* ------------------------------- AlertDialog ------------------------------- */

function AlertDialog(
  props: React.ComponentProps<typeof AlertDialogPrimitive.Root>,
) {
  return (
    <AlertDialogPrimitive.Root
      data-slot="alert-dialog"
      {...props}
    />
  );
}

function AlertDialogTrigger(
  props: React.ComponentProps<typeof AlertDialogPrimitive.Trigger>,
) {
  return (
    <AlertDialogPrimitive.Trigger
      data-slot="alert-dialog-trigger"
      {...props}
    />
  );
}

function AlertDialogContent({
  className,
  container,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Content> & {
  container?: HTMLElement | null;
}) {
  const inherited = usePortalContainer();
  return (
    <AlertDialogPrimitive.Portal
      container={container ?? inherited ?? undefined}
    >
      <AlertDialogPrimitive.Overlay
        data-slot="alert-dialog-overlay"
        className={overlayClassName}
      />
      <AlertDialogPrimitive.Content
        data-slot="alert-dialog-content"
        className={cn(contentClassName, "max-w-md", className)}
        {...props}
      />
    </AlertDialogPrimitive.Portal>
  );
}

function AlertDialogHeader({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-dialog-header"
      className={cn("flex flex-col gap-1.5 text-left", className)}
      {...props}
    />
  );
}

function AlertDialogFooter({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-dialog-footer"
      className={cn(
        "flex flex-col-reverse gap-2 sm:flex-row sm:justify-end",
        className,
      )}
      {...props}
    />
  );
}

function AlertDialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Title>) {
  return (
    <AlertDialogPrimitive.Title
      data-slot="alert-dialog-title"
      className={cn("text-base leading-snug font-medium", className)}
      {...props}
    />
  );
}

function AlertDialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Description>) {
  return (
    <AlertDialogPrimitive.Description
      data-slot="alert-dialog-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

function AlertDialogAction({
  className,
  tone = "default",
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Action> & {
  tone?: "default" | "danger";
}) {
  return (
    <AlertDialogPrimitive.Action
      data-slot="alert-dialog-action"
      className={cn(
        buttonVariants({ variant: "default" }),
        tone === "danger" &&
          "bg-destructive text-white hover:bg-destructive/90 focus-visible:ring-destructive/30",
        className,
      )}
      {...props}
    />
  );
}

function AlertDialogCancel({
  className,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Cancel>) {
  return (
    <AlertDialogPrimitive.Cancel
      data-slot="alert-dialog-cancel"
      className={cn(buttonVariants({ variant: "outline" }), className)}
      {...props}
    />
  );
}

/* --------------------------------- Confirm --------------------------------- */

export interface ConfirmOptions {
  title: React.ReactNode;
  description?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** `danger` styles the confirm button as destructive. */
  tone?: "default" | "danger";
  /** Ask the operator for a free-text reason, e.g. for audit trails. */
  reason?:
    | boolean
    | { label?: string; placeholder?: string; required?: boolean };
}

export interface ConfirmResult {
  readonly confirmed: boolean;
  /** Trimmed reason when `reason` was requested and the dialog was confirmed. */
  readonly reason?: string;
}

export interface ConfirmFunction {
  (options: ConfirmOptions): Promise<boolean>;
  withReason(options: ConfirmOptions): Promise<ConfirmResult>;
}

type ConfirmRequest = (options: ConfirmOptions) => Promise<ConfirmResult>;

const ConfirmContext = React.createContext<ConfirmRequest | null>(null);

const plainText = (value: React.ReactNode) =>
  typeof value === "string" || typeof value === "number" ? String(value) : "";

// Outside a provider (previews, older hosts) native prompts keep flows safe.
const nativeConfirm: ConfirmRequest = async (options) => {
  if (typeof window === "undefined") return { confirmed: false };
  const message = [plainText(options.title), plainText(options.description)]
    .filter(Boolean)
    .join("\n\n");
  if (!options.reason) return { confirmed: window.confirm(message) };
  const required =
    typeof options.reason === "object" && options.reason.required === true;
  const answer = window.prompt(message, "");
  if (answer === null) return { confirmed: false };
  const reason = answer.trim();
  if (required && !reason) return { confirmed: false };
  return { confirmed: true, reason };
};

function toConfirmFunction(request: ConfirmRequest): ConfirmFunction {
  return Object.assign(
    async (options: ConfirmOptions) => (await request(options)).confirmed,
    { withReason: request },
  );
}

interface PendingConfirm {
  id: number;
  options: ConfirmOptions;
  resolve(result: ConfirmResult): void;
}

/** Hosts one confirmation dialog for `useConfirm()` calls below it. */
function ConfirmProvider({ children }: { children?: React.ReactNode }) {
  const [queue, setQueue] = React.useState<readonly PendingConfirm[]>([]);
  const nextId = React.useRef(0);
  const request = React.useCallback<ConfirmRequest>(
    (options) =>
      new Promise<ConfirmResult>((resolve) => {
        const id = ++nextId.current;
        setQueue((current) => [...current, { id, options, resolve }]);
      }),
    [],
  );
  const current = queue[0];
  const settle = React.useCallback(
    (result: ConfirmResult) => {
      if (!current) return;
      current.resolve(result);
      setQueue((items) => items.filter((item) => item.id !== current.id));
    },
    [current],
  );
  // Never leave callers hanging when the provider unmounts.
  const queueRef = React.useRef(queue);
  queueRef.current = queue;
  React.useEffect(
    () => () => {
      for (const item of queueRef.current) item.resolve({ confirmed: false });
    },
    [],
  );
  return (
    <ConfirmContext.Provider value={request}>
      {children}
      {current ? (
        <ConfirmDialog
          key={current.id}
          options={current.options}
          onSettle={settle}
        />
      ) : null}
    </ConfirmContext.Provider>
  );
}

function ConfirmDialog({
  options,
  onSettle,
}: {
  options: ConfirmOptions;
  onSettle(result: ConfirmResult): void;
}) {
  const { t } = useTranslations();
  const [reason, setReason] = React.useState("");
  const reasonId = React.useId();
  const reasonConfig =
    typeof options.reason === "object" ? options.reason : undefined;
  const askReason = Boolean(options.reason);
  const blocked =
    askReason && reasonConfig?.required === true && !reason.trim();
  const confirm = () => {
    if (blocked) return;
    onSettle(
      askReason
        ? { confirmed: true, reason: reason.trim() }
        : { confirmed: true },
    );
  };
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open) onSettle({ confirmed: false });
      }}
    >
      <AlertDialogContent data-tone={options.tone ?? "default"}>
        <AlertDialogHeader>
          <AlertDialogTitle>{options.title}</AlertDialogTitle>
          {options.description ? (
            <AlertDialogDescription>
              {options.description}
            </AlertDialogDescription>
          ) : (
            <AlertDialogDescription className="sr-only">
              {plainText(options.title)}
            </AlertDialogDescription>
          )}
        </AlertDialogHeader>
        {askReason ? (
          <div className="grid gap-1.5">
            <label
              htmlFor={reasonId}
              className="text-sm font-medium"
            >
              {reasonConfig?.label ?? t("common.reason", "Reason")}
            </label>
            <textarea
              id={reasonId}
              autoFocus
              rows={3}
              value={reason}
              required={reasonConfig?.required}
              placeholder={reasonConfig?.placeholder}
              onChange={(event) => setReason(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                  event.preventDefault();
                  confirm();
                }
              }}
              className="field-sizing-content min-h-16 w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
            />
          </div>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel>
            {options.cancelLabel ?? t("common.cancel", "Cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            tone={options.tone}
            disabled={blocked}
            onClick={(event) => {
              event.preventDefault();
              confirm();
            }}
          >
            {options.confirmLabel ?? t("common.confirm", "Confirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/**
 * Promise-based confirmation: `if (await confirm({ title, tone: "danger" }))`.
 * Use `confirm.withReason(...)` to collect an operator reason.
 */
function useConfirm(): ConfirmFunction {
  const request = React.useContext(ConfirmContext) ?? nativeConfirm;
  return React.useMemo(() => toConfirmFunction(request), [request]);
}

export {
  Dialog,
  DialogTrigger,
  DialogClose,
  DialogPortal,
  DialogOverlay,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
  AlertDialog,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogAction,
  AlertDialogCancel,
  ConfirmProvider,
  useConfirm,
};
