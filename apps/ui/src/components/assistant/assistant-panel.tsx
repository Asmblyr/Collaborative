"use client";

import {
  useId,
  useRef,
  useState,
  type ComponentProps,
  type PointerEvent,
  type KeyboardEvent,
} from "react";
import { cn } from "cn";
import { PopoverContent } from "@/components/ui/popover";
import { useUiCopy } from "@/lib/ui-copy";

const DEFAULT_SIZE = { width: 440, height: 660 };
const STORAGE_KEY = "quorum.assistant.panelSize";

type ResizeAxis = "both" | "width" | "height";

interface Drag {
  pointerId: number;
  axis: ResizeAxis;
  x: number;
  y: number;
  width: number;
  height: number;
  right: number;
  bottom: number;
}

function clampSize(
  width: number,
  height: number,
  bounds?: { right: number; bottom: number },
) {
  const maxWidth = bounds
    ? Math.min(bounds.right - 16, window.innerWidth - 32)
    : window.innerWidth - 32;
  const maxHeight = bounds
    ? Math.min(bounds.bottom - 16, window.innerHeight - 96)
    : window.innerHeight - 96;
  return {
    width: Math.max(1, Math.min(maxWidth, Math.max(360, Math.round(width)))),
    height: Math.max(1, Math.min(maxHeight, Math.max(420, Math.round(height)))),
  };
}

function readStoredSize(): { width: number; height: number } | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { width?: unknown; height?: unknown };
    if (
      typeof parsed.width === "number" &&
      Number.isFinite(parsed.width) &&
      typeof parsed.height === "number" &&
      Number.isFinite(parsed.height)
    ) {
      return clampSize(parsed.width, parsed.height);
    }
  } catch {
    // Ignore storage read errors in restricted contexts.
  }
  return null;
}

function writeStoredSize(size: { width: number; height: number }) {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(size));
  } catch {
    // Ignore storage quota / privacy mode errors.
  }
}

export function AssistantPanel({
  children,
  className,
  style,
  ...props
}: ComponentProps<typeof PopoverContent>) {
  const copy = useUiCopy();

  const panel = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [size, setSize] = useState(() => readStoredSize() ?? DEFAULT_SIZE);
  const hintId = useId();

  function applySize(
    width: number,
    height: number,
    bounds?: { right: number; bottom: number },
    persist = false,
  ) {
    const next = clampSize(width, height, bounds);
    setSize(next);
    if (persist) {
      writeStoredSize(next);
    }
    return next;
  }

  function resetSize() {
    setSize(DEFAULT_SIZE);
    writeStoredSize(DEFAULT_SIZE);
  }

  function start(axis: ResizeAxis, event: PointerEvent<HTMLElement>) {
    if (event.button !== 0 || !event.isPrimary || !panel.current) return;
    const bounds = panel.current.getBoundingClientRect();
    drag.current = {
      pointerId: event.pointerId,
      axis,
      x: event.clientX,
      y: event.clientY,
      width: bounds.width,
      height: bounds.height,
      right: bounds.right,
      bottom: bounds.bottom,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  function move(event: PointerEvent<HTMLElement>) {
    const from = drag.current;
    if (!from || event.pointerId !== from.pointerId) return;
    const nextWidth =
      from.axis === "height" ? from.width : from.width + from.x - event.clientX;
    const nextHeight =
      from.axis === "width"
        ? from.height
        : from.height + from.y - event.clientY;
    applySize(nextWidth, nextHeight, from);
  }

  function end(event: PointerEvent<HTMLElement>) {
    const from = drag.current;
    if (!from || from.pointerId !== event.pointerId) return;
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (panel.current) {
      const bounds = panel.current.getBoundingClientRect();
      writeStoredSize({
        width: Math.round(bounds.width),
        height: Math.round(bounds.height),
      });
    }
  }

  function keyboard(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "Home") {
      event.preventDefault();
      resetSize();
      return;
    }
    if (
      !panel.current ||
      !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)
    )
      return;
    event.preventDefault();
    const bounds = panel.current.getBoundingClientRect();
    const step = event.shiftKey ? 64 : 24;
    applySize(
      bounds.width +
        (event.key === "ArrowLeft"
          ? step
          : event.key === "ArrowRight"
            ? -step
            : 0),
      bounds.height +
        (event.key === "ArrowUp"
          ? step
          : event.key === "ArrowDown"
            ? -step
            : 0),
      bounds,
      true,
    );
  }

  return (
    <PopoverContent
      {...props}
      ref={panel}
      side="top"
      align="end"
      sideOffset={12}
      style={{ ...style, width: size.width, height: size.height }}
      className={cn(
        "assistant-panel relative flex max-h-[min(var(--radix-popover-content-available-height),calc(100dvh-6rem))] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-border/80 p-0 shadow-2xl shadow-black/15 data-[state=open]:slide-in-from-bottom-2 data-[state=closed]:slide-out-to-bottom-2 motion-reduce:animate-none sm:max-w-[calc(100vw-2.5rem)] dark:shadow-black/50",
        className,
      )}
    >
      {/* Clean edge resize rails (left, top, top-left corner) without visual corner clutter */}
      <div
        aria-hidden="true"
        className="absolute bottom-3 left-0 top-3 z-20 w-2 touch-none cursor-ew-resize select-none"
        onPointerDown={(event) => start("width", event)}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
        onDoubleClick={resetSize}
      />
      <div
        aria-hidden="true"
        className="absolute left-3 right-3 top-0 z-20 h-2 touch-none cursor-ns-resize select-none"
        onPointerDown={(event) => start("height", event)}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
        onDoubleClick={resetSize}
      />
      <button
        type="button"
        aria-label={copy("Изменить размер панели общения")}
        aria-describedby={hintId}
        title={copy("Изменить размер панели общения")}
        className="absolute left-0 top-0 z-30 size-4 touch-none cursor-nwse-resize select-none rounded-tl-2xl border-0 bg-transparent p-0 outline-none transition-colors hover:bg-primary/10 focus-visible:bg-primary/15 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        onPointerDown={(event) => start("both", event)}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
        onKeyDown={keyboard}
        onDoubleClick={resetSize}
      />
      <span
        id={hintId}
        className="sr-only"
      >
        {copy(
          "Потяните край или угол, либо используйте стрелки. Двойной щелчок или Home вернёт исходный размер.",
        )}
      </span>
      {children}
    </PopoverContent>
  );
}
