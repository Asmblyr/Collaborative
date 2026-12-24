"use client";

import * as React from "react";
import { cn } from "cn";
import { Button } from "@asmblyr/quorum-kit/ui/button";
import { ArrowDownIcon } from "lucide-react";
import { useUiCopy } from "@/lib/ui-copy";

export interface MessageScrollerScrollOptions {
  behavior?: ScrollBehavior;
}

export interface MessageScrollerContextValue {
  isScrollable: boolean;
  isAtStart: boolean;
  isAtEnd: boolean;
  scrollToEnd: (options?: MessageScrollerScrollOptions) => void;
  scrollToStart: (options?: MessageScrollerScrollOptions) => void;
  setViewport: (element: HTMLDivElement | null) => void;
  setContent: (element: HTMLDivElement | null) => void;
}

const MessageScrollerContext =
  React.createContext<MessageScrollerContextValue | null>(null);

const SCROLL_EDGE_THRESHOLD = 48;
const USER_SCROLL_UP_EPSILON = 2;
const INSTANT_SCROLL_GUARD_MS = 120;
const SMOOTH_SCROLL_GUARD_MS = 600;
const SCROLLBAR_EDGE_HIT_PX = 16;

export function computeScrollerMetrics(
  scrollTop: number,
  scrollHeight: number,
  clientHeight: number,
  threshold = SCROLL_EDGE_THRESHOLD,
): {
  isScrollable: boolean;
  isAtStart: boolean;
  isAtEnd: boolean;
} {
  const maxScroll = Math.max(0, scrollHeight - clientHeight);
  const clampedScrollTop = Math.max(0, Math.min(scrollTop, maxScroll));
  const isScrollable = maxScroll > 1;
  const isAtStart = !isScrollable || clampedScrollTop <= threshold;
  const isAtEnd = !isScrollable || maxScroll - clampedScrollTop <= threshold;

  return { isScrollable, isAtStart, isAtEnd };
}

/** Keep auto-scroll attached while content grows or layout clamps; disengage on upward user intent. */
export function nextAutoScrollFollowing({
  previousFollowing,
  previousScrollTop,
  scrollTop,
  previousMaxScroll,
  maxScroll,
  isAtEnd,
  userInteracting,
}: {
  previousFollowing: boolean;
  previousScrollTop: number;
  scrollTop: number;
  previousMaxScroll?: number;
  maxScroll?: number;
  isAtEnd: boolean;
  userInteracting: boolean;
}): boolean {
  if (userInteracting) {
    return false;
  }
  if (isAtEnd) {
    return true;
  }

  const maxScrollShrink =
    previousMaxScroll !== undefined && maxScroll !== undefined
      ? Math.max(0, previousMaxScroll - maxScroll)
      : 0;
  // A scrollTop drop bounded by maxScroll shrinking (composer textarea collapse,
  // provisional activity clearing) is browser clamping, not upward user scroll.
  const clampedByLayout =
    maxScrollShrink > 0 &&
    scrollTop >= previousScrollTop - maxScrollShrink - USER_SCROLL_UP_EPSILON;
  if (
    !clampedByLayout &&
    scrollTop < previousScrollTop - USER_SCROLL_UP_EPSILON
  ) {
    return false;
  }

  return previousFollowing;
}

function MessageScrollerProvider({
  autoScroll = false,
  children,
}: {
  autoScroll?: boolean;
  children?: React.ReactNode;
}) {
  const viewportRef = React.useRef<HTMLDivElement | null>(null);
  const contentRef = React.useRef<HTMLDivElement | null>(null);
  const [mountGeneration, setMountGeneration] = React.useState(0);
  const [metrics, setMetrics] = React.useState({
    isScrollable: false,
    isAtStart: true,
    isAtEnd: true,
  });

  const followingRef = React.useRef(autoScroll);
  const programmaticScrollRef = React.useRef(false);
  const programmaticTimerRef = React.useRef<number | null>(null);
  const settleFrameRef = React.useRef<number | null>(null);
  const followFrameRef = React.useRef<number | null>(null);
  const lastScrollTopRef = React.useRef(0);
  const lastMaxScrollRef = React.useRef(0);
  const userScrollingUpRef = React.useRef(false);
  const scrollbarDraggingRef = React.useRef(false);

  const cancelPendingFrames = React.useCallback(() => {
    if (settleFrameRef.current !== null) {
      window.cancelAnimationFrame(settleFrameRef.current);
      settleFrameRef.current = null;
    }
    if (followFrameRef.current !== null) {
      window.cancelAnimationFrame(followFrameRef.current);
      followFrameRef.current = null;
    }
  }, []);

  const clearProgrammaticGuard = React.useCallback(() => {
    if (programmaticTimerRef.current !== null) {
      window.clearTimeout(programmaticTimerRef.current);
      programmaticTimerRef.current = null;
    }
    programmaticScrollRef.current = false;
  }, []);

  const armProgrammaticGuard = React.useCallback((durationMs: number) => {
    if (programmaticTimerRef.current !== null) {
      window.clearTimeout(programmaticTimerRef.current);
    }
    programmaticScrollRef.current = true;
    programmaticTimerRef.current = window.setTimeout(() => {
      programmaticTimerRef.current = null;
      programmaticScrollRef.current = false;
    }, durationMs);
  }, []);

  const disengageFollowing = React.useCallback(() => {
    userScrollingUpRef.current = true;
    followingRef.current = false;
    cancelPendingFrames();
    clearProgrammaticGuard();
  }, [cancelPendingFrames, clearProgrammaticGuard]);

  const setViewport = React.useCallback((element: HTMLDivElement | null) => {
    if (viewportRef.current !== element) {
      viewportRef.current = element;
      setMountGeneration((generation) => generation + 1);
    }
  }, []);

  const setContent = React.useCallback((element: HTMLDivElement | null) => {
    if (contentRef.current !== element) {
      contentRef.current = element;
      setMountGeneration((generation) => generation + 1);
    }
  }, []);

  const syncMetrics = React.useCallback((element: HTMLDivElement) => {
    const next = computeScrollerMetrics(
      element.scrollTop,
      element.scrollHeight,
      element.clientHeight,
    );
    setMetrics((previous) => {
      if (
        previous.isScrollable === next.isScrollable &&
        previous.isAtStart === next.isAtStart &&
        previous.isAtEnd === next.isAtEnd
      ) {
        return previous;
      }
      return next;
    });
    return next;
  }, []);

  const applyBottomScroll = React.useCallback(
    (element: HTMLDivElement) => {
      const maxScroll = Math.max(
        0,
        element.scrollHeight - element.clientHeight,
      );
      element.scrollTop = maxScroll;
      const clampedScrollTop = Math.max(
        0,
        Math.min(element.scrollTop, maxScroll),
      );
      lastScrollTopRef.current = clampedScrollTop;
      lastMaxScrollRef.current = maxScroll;
      syncMetrics(element);
    },
    [syncMetrics],
  );

  const scrollToBottomInstant = React.useCallback(
    (element: HTMLDivElement, settle = false) => {
      if (settleFrameRef.current !== null) {
        window.cancelAnimationFrame(settleFrameRef.current);
        settleFrameRef.current = null;
      }
      armProgrammaticGuard(INSTANT_SCROLL_GUARD_MS);
      applyBottomScroll(element);
      if (settle) {
        settleFrameRef.current = window.requestAnimationFrame(() => {
          settleFrameRef.current = null;
          if (
            !followingRef.current ||
            userScrollingUpRef.current ||
            scrollbarDraggingRef.current
          ) {
            return;
          }
          const current = viewportRef.current;
          if (!current) {
            return;
          }
          armProgrammaticGuard(INSTANT_SCROLL_GUARD_MS);
          applyBottomScroll(current);
        });
      }
    },
    [applyBottomScroll, armProgrammaticGuard],
  );

  const scrollToEnd = React.useCallback(
    (options?: MessageScrollerScrollOptions) => {
      followingRef.current = true;
      userScrollingUpRef.current = false;
      scrollbarDraggingRef.current = false;
      const element = viewportRef.current;
      if (!element) {
        return;
      }
      const behavior = options?.behavior ?? "smooth";
      if (behavior === "auto" || behavior === "instant") {
        scrollToBottomInstant(element, true);
        return;
      }
      cancelPendingFrames();
      armProgrammaticGuard(SMOOTH_SCROLL_GUARD_MS);
      const maxScroll = Math.max(
        0,
        element.scrollHeight - element.clientHeight,
      );
      element.scrollTo({
        top: maxScroll,
        behavior,
      });
      syncMetrics(element);
    },
    [
      armProgrammaticGuard,
      cancelPendingFrames,
      scrollToBottomInstant,
      syncMetrics,
    ],
  );

  const scrollToStart = React.useCallback(
    (options?: MessageScrollerScrollOptions) => {
      followingRef.current = false;
      userScrollingUpRef.current = false;
      scrollbarDraggingRef.current = false;
      const element = viewportRef.current;
      if (!element) {
        return;
      }
      cancelPendingFrames();
      armProgrammaticGuard(SMOOTH_SCROLL_GUARD_MS);
      element.scrollTo({
        top: 0,
        behavior: options?.behavior ?? "smooth",
      });
      syncMetrics(element);
    },
    [armProgrammaticGuard, cancelPendingFrames, syncMetrics],
  );

  React.useEffect(() => {
    const element = viewportRef.current;
    if (!element) {
      return;
    }

    if (autoScroll && followingRef.current) {
      scrollToBottomInstant(element, true);
    } else {
      const maxScroll = Math.max(
        0,
        element.scrollHeight - element.clientHeight,
      );
      lastScrollTopRef.current = Math.max(
        0,
        Math.min(element.scrollTop, maxScroll),
      );
      lastMaxScrollRef.current = maxScroll;
    }
    const frame = window.requestAnimationFrame(() => {
      syncMetrics(element);
    });

    let lastTouchY: number | null = null;
    const handleWheel = (event: WheelEvent) => {
      if (event.deltaY < 0) {
        disengageFollowing();
      } else if (event.deltaY > 0) {
        userScrollingUpRef.current = false;
      }
    };
    const handleTouchStart = (event: TouchEvent) => {
      lastTouchY = event.touches[0]?.clientY ?? null;
    };
    const handleTouchMove = (event: TouchEvent) => {
      const currentY = event.touches[0]?.clientY;
      if (currentY !== undefined && lastTouchY !== null) {
        if (currentY > lastTouchY + USER_SCROLL_UP_EPSILON) {
          disengageFollowing();
        } else if (currentY < lastTouchY - USER_SCROLL_UP_EPSILON) {
          userScrollingUpRef.current = false;
        }
        lastTouchY = currentY;
      }
    };
    const handleTouchEnd = () => {
      lastTouchY = null;
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === "ArrowUp" ||
        event.key === "PageUp" ||
        event.key === "Home" ||
        (event.key === " " && event.shiftKey)
      ) {
        disengageFollowing();
      } else if (
        event.key === "ArrowDown" ||
        event.key === "PageDown" ||
        event.key === "End" ||
        (event.key === " " && !event.shiftKey)
      ) {
        userScrollingUpRef.current = false;
      }
    };
    const handlePointerDown = (event: PointerEvent) => {
      const hasOverflow = element.scrollHeight > element.clientHeight + 1;
      if (!hasOverflow) {
        return;
      }
      const rect = element.getBoundingClientRect();
      const nearScrollbarEdge =
        rect.right - event.clientX <= SCROLLBAR_EDGE_HIT_PX ||
        event.clientX - rect.left <= SCROLLBAR_EDGE_HIT_PX;
      if (event.target === element || nearScrollbarEdge) {
        scrollbarDraggingRef.current = true;
        clearProgrammaticGuard();
        cancelPendingFrames();
      }
    };
    const handlePointerEnd = () => {
      scrollbarDraggingRef.current = false;
    };
    const handleScroll = () => {
      const maxScroll = Math.max(
        0,
        element.scrollHeight - element.clientHeight,
      );
      const clampedScrollTop = Math.max(
        0,
        Math.min(element.scrollTop, maxScroll),
      );
      const next = syncMetrics(element);

      if (
        clampedScrollTop >
        lastScrollTopRef.current + USER_SCROLL_UP_EPSILON
      ) {
        userScrollingUpRef.current = false;
      }

      if (!programmaticScrollRef.current || scrollbarDraggingRef.current) {
        followingRef.current = nextAutoScrollFollowing({
          previousFollowing: followingRef.current,
          previousScrollTop: lastScrollTopRef.current,
          scrollTop: clampedScrollTop,
          previousMaxScroll: lastMaxScrollRef.current,
          maxScroll,
          isAtEnd: next.isAtEnd,
          userInteracting: userScrollingUpRef.current,
        });
      }

      lastScrollTopRef.current = clampedScrollTop;
      lastMaxScrollRef.current = maxScroll;
    };

    element.addEventListener("wheel", handleWheel, { passive: true });
    element.addEventListener("touchstart", handleTouchStart, { passive: true });
    element.addEventListener("touchmove", handleTouchMove, { passive: true });
    element.addEventListener("touchend", handleTouchEnd, { passive: true });
    element.addEventListener("keydown", handleKeyDown);
    element.addEventListener("pointerdown", handlePointerDown, {
      passive: true,
    });
    window.addEventListener("pointerup", handlePointerEnd, { passive: true });
    window.addEventListener("pointercancel", handlePointerEnd, {
      passive: true,
    });
    element.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      window.cancelAnimationFrame(frame);
      cancelPendingFrames();
      clearProgrammaticGuard();
      scrollbarDraggingRef.current = false;
      element.removeEventListener("wheel", handleWheel);
      element.removeEventListener("touchstart", handleTouchStart);
      element.removeEventListener("touchmove", handleTouchMove);
      element.removeEventListener("touchend", handleTouchEnd);
      element.removeEventListener("keydown", handleKeyDown);
      element.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("pointerup", handlePointerEnd);
      window.removeEventListener("pointercancel", handlePointerEnd);
      element.removeEventListener("scroll", handleScroll);
    };
  }, [
    autoScroll,
    cancelPendingFrames,
    clearProgrammaticGuard,
    disengageFollowing,
    mountGeneration,
    scrollToBottomInstant,
    syncMetrics,
  ]);

  React.useEffect(() => {
    const element = viewportRef.current;
    if (!element) {
      return;
    }

    // ResizeObserver runs after layout and before paint so bottom-locked streaming stays glitch-free.
    const handleResize = () => {
      if (
        autoScroll &&
        followingRef.current &&
        !userScrollingUpRef.current &&
        !scrollbarDraggingRef.current
      ) {
        scrollToBottomInstant(element);
        return;
      }
      syncMetrics(element);
    };

    const handleMutation = () => {
      if (followFrameRef.current !== null) {
        return;
      }
      followFrameRef.current = window.requestAnimationFrame(() => {
        followFrameRef.current = null;
        if (
          autoScroll &&
          followingRef.current &&
          !userScrollingUpRef.current &&
          !scrollbarDraggingRef.current
        ) {
          scrollToBottomInstant(element);
        } else {
          syncMetrics(element);
        }
      });
    };

    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(handleResize)
        : null;
    resizeObserver?.observe(element);

    const contentElement = contentRef.current;
    if (contentElement) {
      resizeObserver?.observe(contentElement);
    }

    const mutationObserver =
      contentElement && typeof MutationObserver !== "undefined"
        ? new MutationObserver(handleMutation)
        : null;
    if (contentElement && mutationObserver) {
      mutationObserver.observe(contentElement, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    }

    return () => {
      if (followFrameRef.current !== null) {
        window.cancelAnimationFrame(followFrameRef.current);
        followFrameRef.current = null;
      }
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
    };
  }, [autoScroll, mountGeneration, scrollToBottomInstant, syncMetrics]);

  const contextValue = React.useMemo<MessageScrollerContextValue>(
    () => ({
      isScrollable: metrics.isScrollable,
      isAtStart: metrics.isAtStart,
      isAtEnd: metrics.isAtEnd,
      scrollToEnd,
      scrollToStart,
      setViewport,
      setContent,
    }),
    [metrics, scrollToEnd, scrollToStart, setContent, setViewport],
  );

  return (
    <MessageScrollerContext.Provider value={contextValue}>
      {children}
    </MessageScrollerContext.Provider>
  );
}

function useMessageScroller(): MessageScrollerContextValue {
  const context = React.useContext(MessageScrollerContext);
  if (!context) {
    throw new Error("MessageScrollerProvider is required");
  }
  return context;
}

function useMessageScrollerScrollable(): boolean {
  return useMessageScroller().isScrollable;
}

function useMessageScrollerVisibility(
  direction: "start" | "end" = "end",
): boolean {
  const { isScrollable, isAtStart, isAtEnd } = useMessageScroller();
  if (!isScrollable) {
    return false;
  }
  return direction === "end" ? !isAtEnd : !isAtStart;
}

function MessageScroller({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="message-scroller"
      className={cn(
        "group/message-scroller relative flex size-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden",
        className,
      )}
      {...props}
    />
  );
}

function MessageScrollerViewport({
  className,
  ...props
}: React.ComponentProps<"div">) {
  const { setViewport } = useMessageScroller();

  return (
    <div
      ref={setViewport}
      data-slot="message-scroller-viewport"
      className={cn(
        "min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain [overflow-anchor:none] [scrollbar-width:thin] [scrollbar-gutter:stable]",
        className,
      )}
      {...props}
    />
  );
}

function MessageScrollerContent({
  className,
  ...props
}: React.ComponentProps<"div">) {
  const { setContent } = useMessageScroller();

  return (
    <div
      ref={setContent}
      data-slot="message-scroller-content"
      className={cn("flex min-h-full flex-col gap-6", className)}
      {...props}
    />
  );
}

function MessageScrollerItem({
  className,
  messageId,
  scrollAnchor = false,
  disableContentVisibility,
  ...props
}: React.ComponentProps<"div"> & {
  messageId?: string;
  scrollAnchor?: boolean;
  disableContentVisibility?: boolean;
}) {
  void disableContentVisibility;
  return (
    <div
      data-slot="message-scroller-item"
      data-message-id={messageId}
      data-scroll-anchor={scrollAnchor || undefined}
      className={cn("min-w-0 shrink-0", className)}
      {...props}
    />
  );
}

function MessageScrollerButton({
  direction = "end",
  className,
  children,
  variant = "secondary",
  size = "icon-sm",
  onClick,
  ...props
}: React.ComponentProps<typeof Button> & {
  direction?: "start" | "end";
}) {
  const copy = useUiCopy();
  const { scrollToEnd, scrollToStart } = useMessageScroller();
  const active = useMessageScrollerVisibility(direction);

  return (
    <Button
      type="button"
      data-slot="message-scroller-button"
      data-direction={direction}
      data-active={active ? "true" : "false"}
      variant={variant}
      size={size}
      tabIndex={active ? 0 : -1}
      aria-hidden={!active || undefined}
      className={cn(
        "absolute inset-s-1/2 -translate-x-1/2 border-border bg-background text-foreground transition-[translate,scale,opacity] duration-200 hover:bg-muted hover:text-foreground data-[active=false]:pointer-events-none data-[active=false]:scale-95 data-[active=false]:opacity-0 data-[active=false]:duration-400 data-[active=false]:ease-[cubic-bezier(0.7,0,0.84,0)] data-[active=true]:translate-y-0 data-[active=true]:scale-100 data-[active=true]:opacity-100 data-[active=true]:ease-[cubic-bezier(0.23,1,0.32,1)] data-[direction=end]:bottom-4 data-[direction=end]:data-[active=false]:translate-y-full data-[direction=start]:top-4 data-[direction=start]:data-[active=false]:-translate-y-full rtl:translate-x-1/2 data-[direction=start]:[&_svg]:rotate-180",
        className,
      )}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented) {
          return;
        }
        if (direction === "end") {
          scrollToEnd({ behavior: "smooth" });
        } else {
          scrollToStart({ behavior: "smooth" });
        }
      }}
      {...props}
    >
      {children ?? (
        <>
          <ArrowDownIcon />
          <span className="sr-only">
            {direction === "end"
              ? copy("К последнему сообщению")
              : copy("К началу переписки")}
          </span>
        </>
      )}
    </Button>
  );
}

export {
  MessageScrollerProvider,
  MessageScroller,
  MessageScrollerViewport,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerButton,
  useMessageScroller,
  useMessageScrollerScrollable,
  useMessageScrollerVisibility,
};
