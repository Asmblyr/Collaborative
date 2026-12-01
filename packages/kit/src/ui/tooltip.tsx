"use client";

import * as React from "react";
import { cn } from "cn";
import { Tooltip as TooltipPrimitive } from "radix-ui";
import { usePortalContainer } from "./portal-container.js";

function TooltipProvider({
  delayDuration = 200,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Provider>) {
  return (
    <TooltipPrimitive.Provider
      data-slot="tooltip-provider"
      delayDuration={delayDuration}
      {...props}
    />
  );
}

function TooltipTrigger(
  props: React.ComponentProps<typeof TooltipPrimitive.Trigger>,
) {
  return (
    <TooltipPrimitive.Trigger
      data-slot="tooltip-trigger"
      {...props}
    />
  );
}

function TooltipContent({
  className,
  sideOffset = 6,
  container,
  children,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Content> & {
  container?: HTMLElement | null;
}) {
  const inherited = usePortalContainer();
  return (
    <TooltipPrimitive.Portal container={container ?? inherited ?? undefined}>
      <TooltipPrimitive.Content
        data-slot="tooltip-content"
        sideOffset={sideOffset}
        className={cn(
          "z-50 w-fit max-w-xs origin-(--radix-tooltip-content-transform-origin) rounded-md bg-foreground px-2.5 py-1.5 text-xs text-balance text-background shadow-md animate-in fade-in-0 zoom-in-95 data-[side=bottom]:slide-in-from-top-1 data-[side=left]:slide-in-from-right-1 data-[side=right]:slide-in-from-left-1 data-[side=top]:slide-in-from-bottom-1 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95",
          className,
        )}
        {...props}
      >
        {children}
      </TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  );
}

type TooltipRootProps = React.ComponentProps<typeof TooltipPrimitive.Root>;

/**
 * Keyboard-accessible tooltip. Either compose `TooltipTrigger`/`TooltipContent`
 * or pass `content` to wrap a single focusable child:
 * `<Tooltip content="p95 latency"><Button>…</Button></Tooltip>`.
 */
function Tooltip({
  content,
  side,
  align,
  delayDuration,
  children,
  ...props
}: TooltipRootProps & {
  content?: React.ReactNode;
  side?: React.ComponentProps<typeof TooltipPrimitive.Content>["side"];
  align?: React.ComponentProps<typeof TooltipPrimitive.Content>["align"];
}) {
  return (
    <TooltipProvider delayDuration={delayDuration}>
      <TooltipPrimitive.Root
        data-slot="tooltip"
        {...props}
      >
        {content === undefined || content === null || content === "" ? (
          children
        ) : (
          <>
            <TooltipTrigger asChild>{children}</TooltipTrigger>
            <TooltipContent
              side={side}
              align={align}
            >
              {content}
            </TooltipContent>
          </>
        )}
      </TooltipPrimitive.Root>
    </TooltipProvider>
  );
}

export { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider };
