import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TranslationProvider } from "@asmblyr/quorum-kit/ui/i18n";
import { Label } from "@asmblyr/quorum-kit/ui/label";
import { Badge } from "@asmblyr/quorum-kit/ui/badge";
import { Switch } from "@asmblyr/quorum-kit/ui/switch";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@asmblyr/quorum-kit/ui/card";
import { Toaster, dismissToast, showToast } from "../src/components/ui/toast";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
  computeScrollerMetrics,
  nextAutoScrollFollowing,
} from "../src/components/ui/message-scroller";
import {
  AssistantLiveStatus,
  AssistantProgress,
} from "../src/components/assistant/assistant-progress";

test("showToast coalesces duplicate active notifications and renders overflow-visible manual popover", (t) => {
  const createdIds = new Set<string>();
  t.after(() => {
    for (const id of createdIds) {
      dismissToast(id);
    }
  });

  const firstId = showToast("Сохранено", "success", 0);
  const secondId = showToast("Сохранено", "success", 0);
  const thirdId = showToast("  Сохранено  ", "success", 0);
  createdIds.add(firstId);

  assert.equal(secondId, firstId, "Repeated identical toast must coalesce");
  assert.equal(
    thirdId,
    firstId,
    "Whitespace-trimmed identical toast must coalesce",
  );

  const errorId = showToast("Ошибка сохранения", "error", 0);
  createdIds.add(errorId);
  assert.notEqual(errorId, firstId);

  const markup = renderToStaticMarkup(createElement(Toaster));
  assert.match(markup, /popover="manual"/);
  assert.match(markup, /overflow-visible/);
  assert.equal(
    [...markup.matchAll(/Сохранено/g)].length,
    1,
    "Only one Saved toast entry should render",
  );
  assert.match(markup, /role="alert"/);
  assert.match(markup, /aria-live="assertive"/);

  dismissToast(firstId);
  dismissToast(errorId);
  const emptyMarkup = renderToStaticMarkup(createElement(Toaster));
  assert.match(emptyMarkup, /class="hidden"/);
});

test("MessageScroller computes stick-to-bottom metrics and localizes jump controls", () => {
  assert.deepEqual(computeScrollerMetrics(0, 300, 300), {
    isScrollable: false,
    isAtStart: true,
    isAtEnd: true,
  });
  assert.deepEqual(computeScrollerMetrics(0, 900, 300), {
    isScrollable: true,
    isAtStart: true,
    isAtEnd: false,
  });
  assert.deepEqual(computeScrollerMetrics(300, 900, 300), {
    isScrollable: true,
    isAtStart: false,
    isAtEnd: false,
  });
  assert.deepEqual(computeScrollerMetrics(570, 900, 300), {
    isScrollable: true,
    isAtStart: false,
    isAtEnd: true,
  });
  // Safari rubber-band overscroll beyond bounds stays clamped cleanly
  assert.deepEqual(computeScrollerMetrics(625, 900, 300), {
    isScrollable: true,
    isAtStart: false,
    isAtEnd: true,
  });
  assert.deepEqual(computeScrollerMetrics(-20, 900, 300), {
    isScrollable: true,
    isAtStart: true,
    isAtEnd: false,
  });

  // Streaming growth (scrollHeight jumped while scrollTop stayed unchanged) keeps following active
  assert.equal(
    nextAutoScrollFollowing({
      previousFollowing: true,
      previousScrollTop: 580,
      scrollTop: 580,
      previousMaxScroll: 600,
      maxScroll: 720,
      isAtEnd: false,
      userInteracting: false,
    }),
    true,
  );
  // Layout shrink clamping scrollTop downward (e.g. composer textarea collapse or previewDraft clearing) keeps following active
  assert.equal(
    nextAutoScrollFollowing({
      previousFollowing: true,
      previousScrollTop: 1000,
      scrollTop: 920,
      previousMaxScroll: 1000,
      maxScroll: 920,
      isAtEnd: false,
      userInteracting: false,
    }),
    true,
  );
  // Upward user scroll when layout did not shrink disengages following
  assert.equal(
    nextAutoScrollFollowing({
      previousFollowing: true,
      previousScrollTop: 580,
      scrollTop: 540,
      previousMaxScroll: 600,
      maxScroll: 600,
      isAtEnd: false,
      userInteracting: false,
    }),
    false,
  );
  // Upward scroll exceeding layout shrink also disengages following
  assert.equal(
    nextAutoScrollFollowing({
      previousFollowing: true,
      previousScrollTop: 1000,
      scrollTop: 860,
      previousMaxScroll: 1000,
      maxScroll: 960,
      isAtEnd: false,
      userInteracting: false,
    }),
    false,
  );
  // Explicit upward wheel/touch disengages following even while still inside the bottom edge threshold
  assert.equal(
    nextAutoScrollFollowing({
      previousFollowing: true,
      previousScrollTop: 580,
      scrollTop: 575,
      previousMaxScroll: 600,
      maxScroll: 600,
      isAtEnd: true,
      userInteracting: true,
    }),
    false,
  );
  // Reaching the bottom edge without upward intent re-engages following
  assert.equal(
    nextAutoScrollFollowing({
      previousFollowing: false,
      previousScrollTop: 400,
      scrollTop: 570,
      previousMaxScroll: 600,
      maxScroll: 600,
      isAtEnd: true,
      userInteracting: false,
    }),
    true,
  );

  const markup = renderToStaticMarkup(
    createElement(
      TranslationProvider,
      { locale: "en" },
      createElement(
        MessageScrollerProvider,
        { autoScroll: true },
        createElement(
          MessageScroller,
          null,
          createElement(
            MessageScrollerViewport,
            null,
            createElement(
              MessageScrollerContent,
              null,
              createElement(
                MessageScrollerItem,
                {
                  messageId: "msg-0",
                },
                "Earlier message",
              ),
              createElement(
                MessageScrollerItem,
                {
                  messageId: "msg-1",
                  scrollAnchor: true,
                  disableContentVisibility: true,
                },
                "Hello",
              ),
            ),
          ),
          createElement(MessageScrollerButton, { direction: "end" }),
        ),
      ),
    ),
  );
  assert.match(markup, /data-slot="message-scroller"/);
  assert.match(markup, /data-message-id="msg-0"/);
  assert.match(markup, /data-message-id="msg-1"/);
  assert.match(markup, /data-active="false"/);
  assert.equal(markup.includes("content-visibility:auto"), false);
  assert.equal(markup.includes("contain-content"), false);
  assert.match(markup, /\[overflow-anchor:none\]/);
  assert.match(markup, /Go to latest message/);
});

test("AssistantLiveStatus keeps thinking indicator visible at turn bottom while AssistantProgress handles work notes", () => {
  const emptyWorkingProgress = renderToStaticMarkup(
    createElement(
      TranslationProvider,
      { locale: "ru" },
      createElement(AssistantProgress, {
        activity: [],
        draft: "",
        working: true,
      }),
    ),
  );
  assert.equal(emptyWorkingProgress, "");

  const liveStatusMarkup = renderToStaticMarkup(
    createElement(
      TranslationProvider,
      { locale: "ru" },
      createElement(AssistantLiveStatus, {
        startedAt: Date.now() - 4_000,
        progress: {
          phase: "model",
          label: "Думаю",
          modelCalls: 1,
          toolCalls: 0,
        },
        stopping: false,
        onStop: () => {},
      }),
    ),
  );
  assert.match(liveStatusMarkup, /data-slot="assistant-live-status"/);
  assert.match(liveStatusMarkup, /role="status"/);
  assert.match(liveStatusMarkup, /Думаю/);
  assert.match(liveStatusMarkup, /Остановить запрос/);

  const finishedProgressMarkup = renderToStaticMarkup(
    createElement(
      TranslationProvider,
      { locale: "ru" },
      createElement(AssistantProgress, {
        activity: [{ kind: "status", text: "Ищу записи" }],
        working: false,
        summary: {
          turnId: "turn-1",
          status: "succeeded",
          errorCode: null,
          requestedModel: "gpt-test",
          models: ["gpt-test"],
          modelCalls: 1,
          toolCalls: 1,
          toolErrors: 0,
          durationMs: 3200,
          usage: {
            inputTokens: 120,
            outputTokens: 64,
            totalTokens: 184,
            cachedTokens: null,
            reasoningTokens: null,
          },
          usageSamples: {
            inputTokens: 1,
            outputTokens: 1,
            totalTokens: 1,
            cachedTokens: 0,
            reasoningTokens: 0,
          },
        },
      }),
    ),
  );
  assert.match(finishedProgressMarkup, /<details/);
  assert.match(finishedProgressMarkup, /Ход работы/);
});

test("Kit-promoted primitives render accessible attributes and slot hooks", () => {
  const markup = renderToStaticMarkup(
    createElement(
      Card,
      { size: "sm" },
      createElement(
        CardHeader,
        null,
        createElement(CardTitle, null, "Workspace"),
        createElement(CardDescription, null, "Shared settings"),
      ),
      createElement(
        CardContent,
        null,
        createElement(Label, { htmlFor: "active-switch" }, "Active"),
        createElement(Switch, {
          id: "active-switch",
          checked: true,
          "aria-label": "Active",
        }),
        createElement(Badge, { variant: "outline" }, "Ready"),
      ),
      createElement(CardFooter, null, "Updated"),
    ),
  );

  assert.match(markup, /data-slot="card"/);
  assert.match(markup, /data-size="sm"/);
  assert.match(markup, /data-slot="label"/);
  assert.match(markup, /role="switch"/);
  assert.match(markup, /aria-checked="true"/);
  assert.match(markup, /data-slot="badge"/);
  assert.match(markup, /data-variant="outline"/);
});
