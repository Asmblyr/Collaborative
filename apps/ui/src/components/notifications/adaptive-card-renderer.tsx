"use client";
import { useState, type ReactNode } from "react";
import type {
  AdaptiveCard,
  AdaptiveCardAction,
  AdaptiveCardElement,
  AdaptiveCardExecuteAction,
  AdaptiveCardIcon,
  AdaptiveCardSpacing,
} from "@asmblyr-collaborative/contracts";
import { Button } from "@asmblyr-collaborative/kit/ui/button";
import { Checkbox } from "@asmblyr-collaborative/kit/ui/checkbox";
import { Input } from "@asmblyr-collaborative/kit/ui/input";
import { Label } from "@asmblyr-collaborative/kit/ui/label";
import { Textarea } from "@asmblyr-collaborative/kit/ui/textarea";
import {
  AlertTriangle,
  AtSign,
  Bell,
  CheckCircle2,
  Clock,
  FileText,
  Info,
  Loader2,
  MessageSquare,
  Sparkles,
  UserCheck,
  type LucideIcon,
} from "lucide-react";
import { renderSafeCardText } from "./card-markdown";
import type { ExecuteActionOutcome } from "./use-notifications";

const ICON_MAP: Record<AdaptiveCardIcon, LucideIcon> = {
  bell: Bell,
  message: MessageSquare,
  "at-sign": AtSign,
  "user-check": UserCheck,
  "check-circle": CheckCircle2,
  "alert-triangle": AlertTriangle,
  info: Info,
  "file-text": FileText,
  sparkles: Sparkles,
  clock: Clock,
};

const SPACING_CLASS: Record<AdaptiveCardSpacing, string> = {
  none: "mt-0",
  small: "mt-1.5",
  default: "mt-2.5",
  medium: "mt-3.5",
  large: "mt-5",
};

const TEXT_SIZE_CLASS = {
  small: "text-xs",
  default: "text-sm",
  medium: "text-base",
  large: "text-lg",
} as const;

const TEXT_WEIGHT_CLASS = {
  lighter: "font-light",
  default: "font-normal",
  bolder: "font-semibold",
} as const;

const TEXT_COLOR_CLASS = {
  default: "text-foreground",
  dark: "text-foreground",
  light: "text-muted-foreground",
  accent: "text-primary",
  good: "text-emerald-700 dark:text-emerald-400",
  warning: "text-amber-700 dark:text-amber-400",
  attention: "text-destructive",
} as const;

const CONTAINER_STYLE_CLASS = {
  default: "",
  emphasis: "rounded-lg bg-muted/50 p-3",
  accent: "rounded-lg border border-primary/20 bg-primary/5 p-3",
  good: "rounded-lg border border-emerald-500/25 bg-emerald-500/10 p-3",
  warning: "rounded-lg border border-amber-500/25 bg-amber-500/10 p-3",
  attention: "rounded-lg border border-destructive/25 bg-destructive/10 p-3",
} as const;

const BADGE_STYLE_CLASS = {
  default: {
    filled: "bg-secondary text-secondary-foreground",
    tint: "bg-muted text-muted-foreground",
  },
  accent: {
    filled: "bg-primary text-primary-foreground",
    tint: "bg-primary/15 text-primary",
  },
  good: {
    filled: "bg-emerald-600 text-white",
    tint: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  },
  warning: {
    filled: "bg-amber-600 text-white",
    tint: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  },
  attention: {
    filled: "bg-destructive text-destructive-foreground",
    tint: "bg-destructive/15 text-destructive",
  },
} as const;

function collectInitialInputs(
  elements: readonly AdaptiveCardElement[],
  values: Record<string, string | string[] | boolean>,
): void {
  for (const el of elements) {
    if (el.type === "Input.Text") {
      values[el.id] = el.value ?? "";
    } else if (el.type === "Input.ChoiceSet") {
      values[el.id] = el.isMultiSelect
        ? el.value
          ? el.value.split(",").filter(Boolean)
          : []
        : (el.value ?? "");
    } else if (el.type === "Input.Toggle") {
      values[el.id] = el.value === (el.valueOn ?? "true");
    } else if (el.type === "Container") {
      collectInitialInputs(el.items, values);
    } else if (el.type === "ColumnSet") {
      for (const col of el.columns) {
        collectInitialInputs(col.items, values);
      }
    }
  }
}

export interface AdaptiveCardRendererProps {
  card: AdaptiveCard;
  compact?: boolean;
  disabled?: boolean;
  onExecute?: (
    actionId: string,
    inputs: Record<string, unknown>,
  ) => Promise<ExecuteActionOutcome>;
  onNavigate?: (target: "record" | "panel") => void;
}

export function AdaptiveCardRenderer({
  card,
  compact = false,
  disabled = false,
  onExecute,
  onNavigate,
}: AdaptiveCardRendererProps) {
  const [values, setValues] = useState<
    Record<string, string | string[] | boolean>
  >(() => {
    const initial: Record<string, string | string[] | boolean> = {};
    collectInitialInputs(card.body, initial);
    return initial;
  });
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] =
    useState<AdaptiveCardExecuteAction | null>(null);
  const [feedback, setFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  async function runAction(action: AdaptiveCardExecuteAction) {
    if (!onExecute || submittingId) {
      return;
    }
    if (action.confirm && confirmAction?.id !== action.id) {
      setConfirmAction(action);
      return;
    }
    setConfirmAction(null);
    setFeedback(null);
    setSubmittingId(action.id);
    try {
      const payload = action.associatedInputs === "none" ? {} : { ...values };
      const outcome = await onExecute(action.id, payload);
      if (outcome.ok) {
        setFeedback({
          kind: "success",
          text: outcome.message || "Действие выполнено",
        });
        const reset: Record<string, string | string[] | boolean> = {};
        collectInitialInputs(card.body, reset);
        setValues(reset);
      } else {
        setFeedback({ kind: "error", text: outcome.error });
      }
    } finally {
      setSubmittingId(null);
    }
  }

  function renderElement(el: AdaptiveCardElement, index: number): ReactNode {
    const spacingClass =
      index === 0 ? "" : SPACING_CLASS[el.spacing ?? "default"];
    const separatorClass =
      "separator" in el && el.separator ? "border-t pt-2.5" : "";

    switch (el.type) {
      case "TextBlock":
        return (
          <p
            key={index}
            className={`${spacingClass} ${separatorClass} ${TEXT_SIZE_CLASS[el.size ?? "default"]} ${TEXT_WEIGHT_CLASS[el.weight ?? "default"]} ${TEXT_COLOR_CLASS[el.color ?? "default"]} ${el.isSubtle ? "opacity-75" : ""} ${el.wrap === false ? "truncate" : "break-words"}`}
            style={
              el.maxLines
                ? {
                    display: "-webkit-box",
                    WebkitLineClamp: el.maxLines,
                    WebkitBoxOrient: "vertical",
                    overflow: "hidden",
                  }
                : undefined
            }
          >
            {renderSafeCardText(el.text)}
          </p>
        );

      case "FactSet":
        return (
          <dl
            key={index}
            className={`${spacingClass} ${separatorClass} grid grid-cols-[minmax(6rem,auto)_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-xs`}
          >
            {el.facts.map((fact, factIndex) => (
              <div
                key={factIndex}
                className="contents"
              >
                <dt className="font-medium text-muted-foreground">
                  {fact.title}
                </dt>
                <dd className="break-words text-foreground">{fact.value}</dd>
              </div>
            ))}
          </dl>
        );

      case "Badge": {
        const style = el.style ?? "default";
        const appearance = el.appearance ?? "tint";
        return (
          <span
            key={index}
            className={`${spacingClass} inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${BADGE_STYLE_CLASS[style][appearance]}`}
          >
            {el.text}
          </span>
        );
      }

      case "Image": {
        const sizeClass =
          el.size === "large"
            ? "size-12"
            : el.size === "medium"
              ? "size-8"
              : "size-6";
        if (el.icon) {
          const Icon = ICON_MAP[el.icon] ?? Bell;
          return (
            <span
              key={index}
              className={`${spacingClass} inline-flex ${sizeClass} shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary`}
              aria-label={el.altText}
            >
              <Icon className="size-4" />
            </span>
          );
        }
        return (
          <img
            key={index}
            src={`/api/files/${encodeURIComponent(el.fileId!)}`}
            alt={el.altText ?? ""}
            className={`${spacingClass} ${sizeClass} shrink-0 object-cover ${el.style === "person" ? "rounded-full" : "rounded-md"}`}
          />
        );
      }

      case "ColumnSet":
        return (
          <div
            key={index}
            className={`${spacingClass} ${separatorClass} flex flex-wrap gap-3`}
          >
            {el.columns.map((col, colIndex) => {
              const alignClass =
                col.verticalContentAlignment === "center"
                  ? "justify-center"
                  : col.verticalContentAlignment === "bottom"
                    ? "justify-end"
                    : "justify-start";
              const widthClass =
                col.width === "auto"
                  ? "shrink-0"
                  : col.width === "stretch" || col.width === undefined
                    ? "min-w-0 flex-1"
                    : "min-w-0";
              return (
                <div
                  key={colIndex}
                  className={`flex flex-col ${alignClass} ${widthClass}`}
                  style={
                    typeof col.width === "number"
                      ? { flexGrow: col.width, flexBasis: 0 }
                      : undefined
                  }
                >
                  {col.items.map((child, childIndex) =>
                    renderElement(child, childIndex),
                  )}
                </div>
              );
            })}
          </div>
        );

      case "Container":
        return (
          <div
            key={index}
            className={`${spacingClass} ${separatorClass} ${CONTAINER_STYLE_CLASS[el.style ?? "default"]}`}
          >
            {el.items.map((child, childIndex) =>
              renderElement(child, childIndex),
            )}
          </div>
        );

      case "Input.Text": {
        if (compact) return null;
        const current =
          typeof values[el.id] === "string" ? (values[el.id] as string) : "";
        return (
          <div
            key={index}
            className={`${spacingClass} space-y-1.5`}
          >
            {el.label && (
              <Label
                htmlFor={`ac-${el.id}`}
                className="text-xs"
              >
                {el.label}
                {el.isRequired && <span className="text-destructive"> *</span>}
              </Label>
            )}
            {el.isMultiline ? (
              <Textarea
                id={`ac-${el.id}`}
                value={current}
                maxLength={el.maxLength}
                placeholder={el.placeholder}
                disabled={disabled || Boolean(submittingId)}
                rows={3}
                onChange={(event) =>
                  setValues((prev) => ({
                    ...prev,
                    [el.id]: event.target.value,
                  }))
                }
              />
            ) : (
              <Input
                id={`ac-${el.id}`}
                value={current}
                maxLength={el.maxLength}
                placeholder={el.placeholder}
                disabled={disabled || Boolean(submittingId)}
                onChange={(event) =>
                  setValues((prev) => ({
                    ...prev,
                    [el.id]: event.target.value,
                  }))
                }
              />
            )}
          </div>
        );
      }

      case "Input.ChoiceSet": {
        if (compact) return null;
        const current = values[el.id];
        return (
          <div
            key={index}
            className={`${spacingClass} space-y-1.5`}
          >
            {el.label && (
              <Label className="text-xs">
                {el.label}
                {el.isRequired && <span className="text-destructive"> *</span>}
              </Label>
            )}
            {el.isMultiSelect ? (
              <div className="space-y-1.5">
                {el.choices.map((choice) => {
                  const selected =
                    Array.isArray(current) && current.includes(choice.value);
                  return (
                    <label
                      key={choice.value}
                      className="flex items-center gap-2 text-xs"
                    >
                      <Checkbox
                        checked={selected}
                        disabled={disabled || Boolean(submittingId)}
                        onCheckedChange={(checked) => {
                          setValues((prev) => {
                            const existing = Array.isArray(prev[el.id])
                              ? (prev[el.id] as string[])
                              : [];
                            const next = checked
                              ? [...new Set([...existing, choice.value])]
                              : existing.filter((v) => v !== choice.value);
                            return { ...prev, [el.id]: next };
                          });
                        }}
                      />
                      <span>{choice.title}</span>
                    </label>
                  );
                })}
              </div>
            ) : el.style === "expanded" ? (
              <div className="space-y-1.5">
                {el.choices.map((choice) => (
                  <label
                    key={choice.value}
                    className="flex items-center gap-2 text-xs"
                  >
                    <input
                      type="radio"
                      name={`ac-${el.id}`}
                      value={choice.value}
                      checked={current === choice.value}
                      disabled={disabled || Boolean(submittingId)}
                      onChange={() =>
                        setValues((prev) => ({
                          ...prev,
                          [el.id]: choice.value,
                        }))
                      }
                    />
                    <span>{choice.title}</span>
                  </label>
                ))}
              </div>
            ) : (
              <select
                value={typeof current === "string" ? current : ""}
                disabled={disabled || Boolean(submittingId)}
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onChange={(event) =>
                  setValues((prev) => ({
                    ...prev,
                    [el.id]: event.target.value,
                  }))
                }
              >
                <option value="">Выберите…</option>
                {el.choices.map((choice) => (
                  <option
                    key={choice.value}
                    value={choice.value}
                  >
                    {choice.title}
                  </option>
                ))}
              </select>
            )}
          </div>
        );
      }

      case "Input.Toggle": {
        if (compact) return null;
        const checked = Boolean(values[el.id]);
        return (
          <label
            key={index}
            className={`${spacingClass} flex items-center gap-2 text-xs`}
          >
            <Checkbox
              checked={checked}
              disabled={disabled || Boolean(submittingId)}
              onCheckedChange={(next) =>
                setValues((prev) => ({ ...prev, [el.id]: Boolean(next) }))
              }
            />
            <span>{el.title}</span>
          </label>
        );
      }
    }
  }

  function renderAction(action: AdaptiveCardAction, index: number) {
    const variant =
      action.style === "destructive"
        ? "destructive"
        : action.style === "positive"
          ? "default"
          : "outline";

    if (action.type === "Action.Navigate") {
      if (!onNavigate) return null;
      return (
        <Button
          key={`nav-${index}`}
          type="button"
          size="sm"
          variant={variant}
          disabled={disabled || Boolean(submittingId)}
          onClick={() => onNavigate(action.target ?? "panel")}
        >
          {action.title}
        </Button>
      );
    }

    if (compact && action.associatedInputs !== "none") {
      return null;
    }

    const busy = submittingId === action.id;
    return (
      <Button
        key={action.id}
        type="button"
        size="sm"
        variant={variant}
        disabled={disabled || Boolean(submittingId) || !onExecute}
        onClick={() => void runAction(action)}
      >
        {busy && <Loader2 className="size-3.5 animate-spin" />}
        {action.title}
      </Button>
    );
  }

  const renderedActions = (card.actions ?? [])
    .map((action, index) => renderAction(action, index))
    .filter(Boolean);

  return (
    <div className="space-y-2">
      <div>{card.body.map((el, index) => renderElement(el, index))}</div>

      {confirmAction && (
        <div
          role="alertdialog"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs"
        >
          <span>{confirmAction.confirm}</span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setConfirmAction(null)}
            >
              Отмена
            </Button>
            <Button
              type="button"
              size="sm"
              variant={
                confirmAction.style === "destructive"
                  ? "destructive"
                  : "default"
              }
              onClick={() => void runAction(confirmAction)}
            >
              Подтвердить
            </Button>
          </div>
        </div>
      )}

      {feedback && (
        <p
          role={feedback.kind === "error" ? "alert" : "status"}
          className={`text-xs ${feedback.kind === "error" ? "text-destructive" : "text-emerald-700 dark:text-emerald-400"}`}
        >
          {feedback.text}
        </p>
      )}

      {renderedActions.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {renderedActions}
        </div>
      )}
    </div>
  );
}
