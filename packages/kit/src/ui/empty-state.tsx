import * as React from "react";
import { cn } from "cn";

/** Friendly placeholder for empty lists, missing data and first-run screens. */
function EmptyState({
  className,
  icon,
  title,
  description,
  action,
  children,
  ...props
}: Omit<React.ComponentProps<"div">, "title"> & {
  icon?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Primary call to action, e.g. a Button. */
  action?: React.ReactNode;
}) {
  return (
    <div
      data-slot="empty-state"
      className={cn(
        "flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed px-6 py-10 text-center",
        className,
      )}
      {...props}
    >
      {icon ? (
        <div
          data-slot="empty-state-icon"
          aria-hidden="true"
          className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground [&>svg]:size-5"
        >
          {icon}
        </div>
      ) : null}
      <div className="flex max-w-sm flex-col gap-1">
        <p
          data-slot="empty-state-title"
          className="text-sm font-medium text-foreground"
        >
          {title}
        </p>
        {description ? (
          <p
            data-slot="empty-state-description"
            className="text-sm text-balance text-muted-foreground"
          >
            {description}
          </p>
        ) : null}
      </div>
      {action ? (
        <div
          data-slot="empty-state-action"
          className="flex flex-wrap items-center justify-center gap-2"
        >
          {action}
        </div>
      ) : null}
      {children}
    </div>
  );
}

export { EmptyState };
