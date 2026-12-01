import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";
import { Slot } from "radix-ui";

const badgeVariants = cva(
  "group/badge inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-4xl border border-transparent px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-all focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-3!",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground [a]:hover:bg-primary/80",
        secondary:
          "bg-secondary text-secondary-foreground [a]:hover:bg-secondary/80",
        destructive:
          "bg-destructive/10 text-destructive focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:focus-visible:ring-destructive/40 [a]:hover:bg-destructive/20",
        outline:
          "border-border text-foreground [a]:hover:bg-muted [a]:hover:text-muted-foreground",
        ghost:
          "hover:bg-muted hover:text-muted-foreground dark:hover:bg-muted/50",
        link: "text-primary underline-offset-4 hover:underline",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

function Badge({
  className,
  variant = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "span";

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  );
}

export type StatusBadgeTone = "neutral" | "ok" | "warn" | "crit" | "info";

// Semantic host tokens with fallbacks for hosts or previews without them.
const statusToneClasses: Record<StatusBadgeTone, string> = {
  neutral: "border-border bg-muted text-muted-foreground",
  ok: "border-[var(--status-ok-border,color-mix(in_oklch,var(--status-ok,oklch(0.6_0.15_150))_35%,transparent))] bg-[var(--status-ok-bg,color-mix(in_oklch,var(--status-ok,oklch(0.6_0.15_150))_14%,transparent))] text-[var(--status-ok-fg,oklch(0.45_0.12_150))] dark:text-[var(--status-ok-fg,oklch(0.8_0.14_150))]",
  warn: "border-[var(--status-warn-border,color-mix(in_oklch,var(--status-warn,oklch(0.72_0.16_65))_35%,transparent))] bg-[var(--status-warn-bg,color-mix(in_oklch,var(--status-warn,oklch(0.72_0.16_65))_14%,transparent))] text-[var(--status-warn-fg,oklch(0.48_0.12_55))] dark:text-[var(--status-warn-fg,oklch(0.84_0.13_75))]",
  crit: "border-[var(--status-crit-border,color-mix(in_oklch,var(--status-crit,oklch(0.6_0.2_25))_35%,transparent))] bg-[var(--status-crit-bg,color-mix(in_oklch,var(--status-crit,oklch(0.6_0.2_25))_14%,transparent))] text-[var(--status-crit-fg,oklch(0.5_0.18_25))] dark:text-[var(--status-crit-fg,oklch(0.8_0.12_20))]",
  info: "border-[var(--status-info-border,color-mix(in_oklch,var(--status-info,oklch(0.6_0.15_245))_35%,transparent))] bg-[var(--status-info-bg,color-mix(in_oklch,var(--status-info,oklch(0.6_0.15_245))_14%,transparent))] text-[var(--status-info-fg,oklch(0.47_0.13_250))] dark:text-[var(--status-info-fg,oklch(0.82_0.1_240))]",
};

const statusDotClasses: Record<StatusBadgeTone, string> = {
  neutral: "bg-muted-foreground",
  ok: "bg-[var(--status-ok,oklch(0.6_0.15_150))]",
  warn: "bg-[var(--status-warn,oklch(0.72_0.16_65))]",
  crit: "bg-[var(--status-crit,oklch(0.6_0.2_25))]",
  info: "bg-[var(--status-info,oklch(0.6_0.15_245))]",
};

/** Class names for custom elements that should match a status tone. */
function statusToneClassName(tone: StatusBadgeTone = "neutral"): string {
  return statusToneClasses[tone] ?? statusToneClasses.neutral;
}

/**
 * Semantic status pill. Tone carries meaning; color comes from host
 * `--status-{ok,warn,crit,info}` tokens (`-fg`, `-bg`, `-border` variants).
 */
function StatusBadge({
  className,
  tone = "neutral",
  dot = true,
  pulse = false,
  icon,
  children,
  ...props
}: React.ComponentProps<"span"> & {
  tone?: StatusBadgeTone;
  /** Leading status dot. Ignored when an icon is provided. */
  dot?: boolean;
  /** Animate the dot for live or in-progress states. */
  pulse?: boolean;
  icon?: React.ReactNode;
}) {
  return (
    <span
      data-slot="status-badge"
      data-tone={tone}
      className={cn(
        "inline-flex h-5 w-fit shrink-0 items-center gap-1.5 overflow-hidden rounded-full border px-2 text-xs font-medium whitespace-nowrap tabular-nums [&>svg]:pointer-events-none [&>svg]:size-3",
        statusToneClassName(tone),
        className,
      )}
      {...props}
    >
      {icon ??
        (dot ? (
          <span
            aria-hidden="true"
            data-slot="status-badge-dot"
            className={cn(
              "size-1.5 shrink-0 rounded-full",
              statusDotClasses[tone] ?? statusDotClasses.neutral,
              pulse && "animate-pulse",
            )}
          />
        ) : null)}
      {children}
    </span>
  );
}

export { Badge, badgeVariants, StatusBadge, statusToneClassName };
