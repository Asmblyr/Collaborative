"use client";

import { useLayoutEffect, useRef } from "react";
import { useMessageScroller } from "@/components/ui/message-scroller";

/** A sent message or new turn resumes following; incoming tokens respect manual upward scrolling. */
export function AssistantScrollOnSend({
  messageId,
  pending = false,
}: {
  messageId: string | undefined;
  pending?: boolean;
}) {
  const { scrollToEnd } = useMessageScroller();
  const previousMessageId = useRef(messageId);
  const previousPending = useRef(pending);

  useLayoutEffect(() => {
    const previous = previousMessageId.current;
    const wasPending = previousPending.current;
    previousMessageId.current = messageId;
    previousPending.current = pending;

    if ((messageId && messageId !== previous) || (pending && !wasPending)) {
      scrollToEnd({ behavior: "auto" });
    }
  }, [messageId, pending, scrollToEnd]);

  return null;
}
