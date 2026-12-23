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

  // Streaming growth (scrollHeight jumped while scrollTop stayed unchanged) keeps following active
  assert.equal(
    nextAutoScrollFollowing({
      previousFollowing: true,
      previousScrollTop: 580,
      scrollTop: 580,
      isAtEnd: false,
      userInteracting: false,
    }),
    true,
  );
  // Upward user scroll disengages following
  assert.equal(
    nextAutoScrollFollowing({
      previousFollowing: true,
      previousScrollTop: 580,
      scrollTop: 540,
      isAtEnd: false,
      userInteracting: false,
    }),
    false,
  );
  // Explicit upward wheel/touch disengages following even before scrollTop drops
  assert.equal(
    nextAutoScrollFollowing({
      previousFollowing: true,
      previousScrollTop: 580,
      scrollTop: 580,
      isAtEnd: false,
      userInteracting: true,
    }),
    false,
  );
  // Reaching the bottom edge re-engages following
  assert.equal(
    nextAutoScrollFollowing({
      previousFollowing: false,
      previousScrollTop: 400,
      scrollTop: 570,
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
  assert.match(markup, /data-message-id="msg-1"/);
  assert.match(markup, /data-active="false"/);
  assert.equal(markup.includes("content-visibility:auto"), false);
  assert.match(markup, /Go to latest message/);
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
