import assert from "node:assert/strict";
import test from "node:test";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { defineUiPlugin } from "../dist/ui.js";
import {
  PluginRouterProvider,
  collectionHref,
  pluginHref,
  usePluginRouter,
} from "../dist/ui/router.js";
import * as routerAlias from "@asmblyr-collaborative/kit/router";
import { StatusBadge, Badge } from "../dist/ui/badge.js";
import { EmptyState } from "../dist/ui/empty-state.js";
import { Skeleton } from "../dist/ui/skeleton.js";
import { ToastProvider, useToast } from "../dist/ui/toast.js";
import { ConfirmProvider, useConfirm } from "../dist/ui/dialog.js";

const component = () => null;

test("page navigation metadata is optional and validated", () => {
  const legacy = { id: "home", title: "Home", component };
  assert.equal(defineUiPlugin({ pages: [legacy] }).pages?.[0], legacy);
  const page = {
    id: "ops",
    title: "Operations",
    component,
    icon: "ShieldAlert",
    group: "monitoring",
    workspace: "operations",
    order: 10,
    description: "Live operational overview",
    badge: { endpoint: "/alerts/count", pollIntervalMs: 30_000 },
  };
  assert.equal(defineUiPlugin({ pages: [page] }).pages?.[0], page);
  for (const [field, value] of [
    ["icon", "not an icon"],
    ["icon", ""],
    ["group", "  "],
    ["workspace", 7],
    ["order", Number.NaN],
    ["description", "x".repeat(501)],
    ["badge", { endpoint: "https://example.com/count" }],
    ["badge", { endpoint: "//example.com/count" }],
    ["badge", { endpoint: "/count", pollIntervalMs: 0 }],
    ["badge", null],
  ]) {
    assert.throws(
      () => defineUiPlugin({ pages: [{ ...legacy, [field]: value }] }),
      new RegExp(`Invalid plugin page home: ${field}`),
      `${field}=${JSON.stringify(value)}`,
    );
  }
});

test("router helpers build encoded links that keep workspace context", () => {
  const preserved = new URLSearchParams({ workspace: "w1" });
  assert.equal(collectionHref("orders"), "/items/orders");
  assert.equal(
    collectionHref("orders", "a/b", preserved),
    "/items/orders/a%2Fb?workspace=w1",
  );
  assert.equal(
    collectionHref("orders", 5, preserved),
    "/items/orders/5?workspace=w1",
  );
  assert.equal(pluginHref("ops"), "/extensions/ops");
  assert.equal(
    pluginHref(
      "ops",
      "health",
      { tab: "dlq", empty: null, tags: ["a", "b"] },
      preserved,
    ),
    "/extensions/ops/health?workspace=w1&tab=dlq&tags=a&tags=b",
  );
  assert.equal(
    pluginHref(
      "ops",
      "health",
      new URLSearchParams({ workspace: "w2" }),
      preserved,
    ),
    "/extensions/ops/health?workspace=w2",
  );
  assert.equal(routerAlias.pluginHref, pluginHref);
});

test("router provider merges search params and delegates navigation", () => {
  const calls = [];
  let router;
  const Probe = () => {
    router = usePluginRouter();
    return null;
  };
  renderToStaticMarkup(
    h(
      PluginRouterProvider,
      {
        searchParams: new URLSearchParams("workspace=w1&tab=a&page=2"),
        pathname: "/extensions/ops/health",
        navigate: (href, options) => calls.push([href, options]),
      },
      h(Probe),
    ),
  );
  assert.equal(router.searchParams.get("tab"), "a");
  router.setSearchParams({ tab: "b", page: null });
  router.setSearchParams(new URLSearchParams({ q: "x" }), { replace: false });
  router.setSearchParams((current) => ({
    page: Number(current.get("page")) + 1,
  }));
  router.navigate("/items/orders");
  assert.deepEqual(calls, [
    [
      "/extensions/ops/health?workspace=w1&tab=b",
      { replace: true, scroll: false },
    ],
    [
      "/extensions/ops/health?q=x&workspace=w1",
      { replace: false, scroll: false },
    ],
    [
      "/extensions/ops/health?workspace=w1&tab=a&page=3",
      { replace: true, scroll: false },
    ],
    ["/items/orders", undefined],
  ]);
  assert.equal(
    router.linkToCollection("orders", "1"),
    "/items/orders/1?workspace=w1",
  );
  assert.equal(
    router.linkToPlugin("ops", "logs", { level: "error" }),
    "/extensions/ops/logs?workspace=w1&level=error",
  );
});

test("hooks degrade gracefully outside providers during SSR", async () => {
  let router;
  let toast;
  let confirm;
  const Probe = () => {
    router = usePluginRouter();
    toast = useToast();
    confirm = useConfirm();
    return null;
  };
  renderToStaticMarkup(h(Probe));
  assert.equal(router.searchParams.toString(), "");
  assert.equal(router.linkToCollection("orders"), "/items/orders");
  assert.doesNotThrow(() => router.navigate("/items/orders"));
  assert.match(toast.toast("Saved"), /^toast-/);
  assert.equal(await confirm({ title: "Delete?" }), false);
  assert.deepEqual(
    await confirm.withReason({ title: "Pause?", reason: true }),
    {
      confirmed: false,
    },
  );
});

test("providers render children and forward toasts to a host bridge", () => {
  const shown = [];
  let toast;
  const Probe = () => {
    toast = useToast();
    return h("span", null, "child");
  };
  const html = renderToStaticMarkup(
    h(
      ToastProvider,
      { bridge: { show: (record) => shown.push(record), dismiss() {} } },
      h(ConfirmProvider, null, h(Probe)),
    ),
  );
  assert.equal(html, "<span>child</span>");
  const id = toast.toast({ title: "Done", tone: "ok", id: "fixed" });
  assert.equal(id, "fixed");
  assert.deepEqual(shown, [{ title: "Done", tone: "ok", id: "fixed" }]);
});

test("display components render semantic markup", () => {
  const badge = renderToStaticMarkup(h(StatusBadge, { tone: "crit" }, "Down"));
  assert.match(badge, /data-tone="crit"/);
  assert.match(badge, /--status-crit-fg/);
  assert.match(badge, /Down/);
  assert.match(
    renderToStaticMarkup(h(StatusBadge, null, "Idle")),
    /data-tone="neutral"/,
  );
  assert.match(
    renderToStaticMarkup(h(Badge, null, "Legacy")),
    /data-slot="badge"/,
  );
  const empty = renderToStaticMarkup(
    h(EmptyState, { title: "No incidents", description: "All clear" }),
  );
  assert.match(empty, /No incidents/);
  assert.match(empty, /All clear/);
  assert.match(renderToStaticMarkup(h(Skeleton)), /aria-hidden="true"/);
});
