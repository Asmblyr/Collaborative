import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { extractStaticPluginPages } from "../scripts/plugin-nav-meta.mjs";
import {
  mergeResolvedPluginPages,
  PluginRegistryProvider,
  usePluginPages,
} from "../src/components/plugins/registry";
import { createUiPluginLoader } from "../src/components/plugins/registry-loader";
import {
  partitionPluginPages,
  resolvePluginNavigation,
} from "../src/components/plugins/plugin-nav-model";
import { resolveCollectionVisual } from "../src/components/layout/lucide-icon";
import { initialNavigationSettings } from "@asmblyr-collaborative/contracts";
import {
  aggregateWorkspaceBadge,
  normalizeBadgeResponse,
} from "../src/components/plugins/use-plugin-badges";
import {
  buildPluginCollectionHref,
  buildPluginPageHref,
  mergePluginSearchParams,
} from "../src/components/plugins/plugin-router-host";
import {
  formatPluginNamespace,
  matchesWorkspace,
  workspaceAccent,
  workspaceMonogram,
} from "../src/lib/workspace-accent";
import {
  filterPaletteItems,
  scorePaletteMatch,
} from "../src/lib/command-palette-search";
import { pageTitle } from "../src/components/layout/page-title";
import { SidebarInset } from "../src/components/ui/sidebar";
import type { ResolvedPluginPage } from "../src/components/plugins/plugin-nav-types";

test("extractStaticPluginPages parses optional nav metadata statically without executing plugin code", () => {
  const source = `
    "use client";
    // Comment with fake pages: [{ id: "ignored", title: "Ignored" }]
    import { defineUiPlugin } from "@asmblyr-collaborative/kit/ui";
    export default defineUiPlugin({
      pages: [
        {
          id: "live-ops",
          title: "Live Operations",
          titleKey: "ops.title",
          icon: "Activity",
          group: "Operations",
          workspace: "ops",
          order: 10,
          description: "Monitor active workers and queues",
          badge: { endpoint: "/ops/alerts-count", pollIntervalMs: 30000 },
          component: OpsPage,
        },
        {
          id: "health",
          title: "Data Health",
          icon: "ShieldAlert",
          order: 20,
          component: HealthPage,
        },
      ],
    });
  `;
  const pages = extractStaticPluginPages(source, "@acme/plugin-ops", "ops");
  assert.equal(pages.length, 2);
  assert.deepEqual(pages[0], {
    packageName: "@acme/plugin-ops",
    namespace: "ops",
    id: "live-ops",
    title: "Live Operations",
    titleKey: "ops.title",
    icon: "Activity",
    group: "Operations",
    workspace: "ops",
    order: 10,
    description: "Monitor active workers and queues",
    badge: { endpoint: "/ops/alerts-count", pollIntervalMs: 30000 },
  });
  assert.deepEqual(pages[1], {
    packageName: "@acme/plugin-ops",
    namespace: "ops",
    id: "health",
    title: "Data Health",
    icon: "ShieldAlert",
    order: 20,
  });
});

test("mergeResolvedPluginPages surfaces static SSR pages immediately and replaces with live modules when loaded", () => {
  const staticPages = [
    {
      packageName: "@acme/a",
      namespace: "alpha",
      id: "home",
      title: "Alpha Static",
      icon: "Activity",
      order: 20,
    },
    {
      packageName: "@acme/b",
      namespace: "beta",
      id: "home",
      title: "Beta Static",
      icon: "Gauge",
      order: 5,
    },
  ];
  const translate = (_cat: string, _key?: string, fallback?: string) =>
    fallback ?? "";

  // SSR before dynamic chunks load: both static pages are immediately available, sorted by order.
  const ssrPages = mergeResolvedPluginPages([], staticPages, translate);
  assert.deepEqual(
    ssrPages.map((p) => [p.id, p.namespace, p.title, Boolean(p.component)]),
    [
      ["home", "beta", "Beta Static", false],
      ["home", "alpha", "Alpha Static", false],
    ],
  );

  // After @acme/a loads dynamically, it replaces the static entry without duplicates.
  const Comp = () => null;
  const hydratedPages = mergeResolvedPluginPages(
    [
      {
        packageName: "@acme/a",
        namespace: "alpha",
        definition: {
          pages: [
            {
              id: "home",
              title: "Alpha Live",
              icon: "Activity",
              order: 20,
              component: Comp,
            },
          ],
        },
      },
    ],
    staticPages,
    translate,
  );
  assert.equal(hydratedPages.length, 2);
  assert.equal(hydratedPages[1].title, "Alpha Live");
  assert.equal(hydratedPages[1].component, Comp);
});

test("PluginRegistryProvider renders enabled plugin pages synchronously on SSR without waiting for client hydration", () => {
  function Probe() {
    const pages = usePluginPages();
    return createElement(
      "ul",
      null,
      pages.map((page) =>
        createElement("li", { key: page.href }, `${page.href}:${page.title}`),
      ),
    );
  }
  const html = renderToStaticMarkup(
    createElement(
      PluginRegistryProvider,
      { enabled: ["@asmblyr-collaborative/plugin-yandex-tracker"] },
      createElement(Probe),
    ),
  );
  assert.match(html, /\/extensions\/tracker\/settings/);
});

test("createUiPluginLoader.peek returns resolved enabled plugins synchronously", async () => {
  const loader = createUiPluginLoader([
    {
      packageName: "demo",
      namespace: "demo",
      load: async () => ({ default: {} }),
    },
  ]);
  assert.equal(loader.peek(["demo"]).plugins.length, 0);
  await loader.load(["demo"]);
  assert.equal(loader.peek(["demo"]).plugins.length, 1);
  assert.equal(loader.peek([]).plugins.length, 0);
});

test("workspace accent, monogram, and workspace matching behave deterministically", () => {
  assert.equal(workspaceMonogram("Sales Operations"), "SO");
  assert.equal(workspaceMonogram("Catalog"), "CA");
  assert.equal(workspaceMonogram("Отдел продаж"), "ОП");
  assert.equal(formatPluginNamespace("order_sync"), "Order Sync");

  const ws = { id: "ws-1", name: "Operations & Monitoring", slug: "ops" };
  assert.equal(matchesWorkspace("ops", ws), true);
  assert.equal(matchesWorkspace("operations", ws), true);
  assert.equal(matchesWorkspace("ws-1", ws), true);
  assert.equal(matchesWorkspace("billing", ws), false);

  const a1 = workspaceAccent({ id: "1", name: "Analytics" });
  const a2 = workspaceAccent({ id: "2", name: "Analytics" });
  assert.equal(a1.solid, a2.solid);
  assert.equal(
    workspaceAccent({ id: "3", name: "Custom", accent: "#123456" }).solid,
    "#123456",
  );
});

test("partitionPluginPages groups cleanly in All mode and scopes to active workspace", () => {
  const pages: ResolvedPluginPage[] = [
    {
      id: "queues",
      title: "Queues",
      namespace: "ops",
      packageName: "p1",
      href: "/extensions/ops/queues",
      group: "Operations",
      workspace: "ops",
      order: 20,
    },
    {
      id: "routes",
      title: "Routes",
      namespace: "ops",
      packageName: "p1",
      href: "/extensions/ops/routes",
      group: "Operations",
      workspace: "ops",
      order: 10,
    },
    {
      id: "metrics",
      title: "Metrics",
      namespace: "bi",
      packageName: "p2",
      href: "/extensions/bi/metrics",
      group: "Analytics",
      workspace: "analytics",
      order: 5,
    },
  ];

  const all = partitionPluginPages(pages, null);
  assert.equal(all.secondary.length, 0);
  assert.deepEqual(
    all.primary.map((group) => [group.label, group.pages.map((p) => p.id)]),
    [
      ["Analytics", ["metrics"]],
      ["Operations", ["routes", "queues"]],
    ],
  );

  const scoped = partitionPluginPages(pages, {
    id: "w1",
    name: "Ops",
    slug: "ops",
  });
  assert.deepEqual(
    scoped.primary.flatMap((group) => group.pages.map((p) => p.id)),
    ["routes", "queues"],
  );
  assert.deepEqual(
    scoped.secondary.map((p) => p.id),
    ["metrics"],
  );
});

test("badge normalization and workspace aggregation respect tone priority", () => {
  assert.equal(normalizeBadgeResponse({ count: 0 }), null);
  assert.equal(normalizeBadgeResponse(null), null);
  assert.deepEqual(normalizeBadgeResponse({ count: 4, tone: "warn" }), {
    count: 4,
    label: undefined,
    tone: "warn",
  });
  assert.deepEqual(
    aggregateWorkspaceBadge([
      { count: 2, tone: "info" },
      { count: 3, tone: "crit" },
      { count: 0, tone: "ok" },
    ]),
    { count: 5, tone: "crit" },
  );
});

test("command palette search matches plugin pages and collections with ё/е normalization and ranking", () => {
  const items = [
    {
      id: "app:health",
      title: "Platform Health",
      subtitle: "Monitor pipeline throughput",
      keywords: ["analytics", "metrics"],
    },
    {
      id: "col:orders",
      title: "Заказы и расчёты",
      subtitle: "orders",
      keywords: ["commerce"],
    },
  ];
  assert.equal(filterPaletteItems(items, "he")[0]?.id, "app:health");
  assert.equal(filterPaletteItems(items, "расчеты")[0]?.id, "col:orders");
  assert.equal(filterPaletteItems(items, "pipeline")[0]?.id, "app:health");
  assert.equal(filterPaletteItems(items, "nonexistent").length, 0);
  assert.ok(
    scorePaletteMatch(items[0], "platform") >
      scorePaletteMatch(items[0], "throughput"),
  );
});

test("plugin router helpers preserve workspace parameter across links and search updates", () => {
  const current = new URLSearchParams("workspace=ws-1&tab=logs");
  const updated = mergePluginSearchParams(current, {
    tab: "routes",
    filter: "err",
  });
  assert.equal(updated.get("workspace"), "ws-1");
  assert.equal(updated.get("tab"), "routes");
  assert.equal(updated.get("filter"), "err");

  assert.equal(
    buildPluginCollectionHref("orders", 42, "ws-1"),
    "/items/orders/42?workspace=ws-1",
  );
  assert.equal(
    buildPluginPageHref("ops", "logs", { target: "worker-1" }, "ws-1"),
    "/extensions/ops/logs?target=worker-1&workspace=ws-1",
  );
});

test("extension routes do not fall back to Collections title and SidebarInset avoids nested main landmark", () => {
  const title = pageTitle("/extensions/live_ops/worker-health");
  assert.equal(title, "Live Ops / Worker Health");
  assert.doesNotMatch(title, /Коллекции|Collections/);

  const insetHtml = renderToStaticMarkup(
    createElement(SidebarInset, null, createElement("span", null, "body")),
  );
  assert.match(insetHtml, /^<div /);
  assert.doesNotMatch(insetHtml, /<main/);
});

test("resolvePluginNavigation respects global mode, per-extension overrides, hiding, and workspace scope", () => {
  const pages: ResolvedPluginPage[] = [
    {
      id: "overview",
      title: "Operations Console",
      namespace: "ops",
      packageName: "p1",
      href: "/extensions/ops/overview",
      icon: "Activity",
      order: 20,
    },
    {
      id: "health",
      title: "Health Monitor",
      namespace: "health",
      packageName: "p2",
      href: "/extensions/health/health",
      icon: "Shield",
      order: 10,
    },
    {
      id: "internal",
      title: "Internal Tool",
      namespace: "util",
      packageName: "p3",
      href: "/extensions/util/internal",
      placement: "launcher",
      order: 30,
    },
  ];

  // Default switcher mode puts unpinned pages in switcher and respects plugin hint ("launcher").
  const defaultNav = resolvePluginNavigation(
    pages,
    initialNavigationSettings,
    null,
  );
  assert.deepEqual(
    defaultNav.switcher.map((p) => p.href),
    ["/extensions/health/health", "/extensions/ops/overview"],
  );
  assert.deepEqual(
    defaultNav.launcher.map((p) => p.href),
    ["/extensions/util/internal"],
  );
  assert.equal(defaultNav.sidebar.length, 0);

  // Admin overrides: pin one to topbar with custom label/icon, hide internal, scope health to ws-ops.
  const customNav = resolvePluginNavigation(
    pages,
    {
      extensionMode: "switcher",
      iconStyle: "tinted",
      extensions: {
        "/extensions/ops/overview": {
          placement: "topbar",
          label: "Ops",
          icon: "Radar",
          order: 1,
        },
        "/extensions/health/health": {
          workspaces: ["ws-ops"],
        },
        "/extensions/util/internal": {
          placement: "hidden",
        },
      },
      collectionIcons: {},
    },
    { id: "ws-sales", name: "Sales", slug: "sales" },
  );

  assert.equal(customNav.topbar.length, 1);
  assert.equal(customNav.topbar[0]?.title, "Ops");
  assert.equal(customNav.topbar[0]?.icon, "Radar");
  assert.equal(customNav.switcher.length, 0);
  assert.equal(customNav.hidden.length, 1);
  assert.equal(customNav.hidden[0]?.href, "/extensions/util/internal");
  // Hidden pages stay indexed in `all` for command palette & direct URL access.
  assert.equal(customNav.all.length, 3);
});

test("resolveCollectionVisual infers distinct semantic icons and honors custom overrides", () => {
  assert.equal(resolveCollectionVisual({ name: "shops" }).iconName, "Store");
  assert.equal(
    resolveCollectionVisual({ name: "shop_skus" }).iconName,
    "Package",
  );
  assert.equal(
    resolveCollectionVisual({ name: "shop_searches" }).iconName,
    "Search",
  );
  assert.equal(
    resolveCollectionVisual({ name: "shop_addresses" }).iconName,
    "MapPin",
  );
  assert.equal(resolveCollectionVisual({ name: "clients" }).iconName, "Users");
  assert.equal(
    resolveCollectionVisual({ name: "countries" }).iconName,
    "Globe",
  );
  assert.equal(
    resolveCollectionVisual({ name: "proxy_profiles" }).iconName,
    "Network",
  );
  assert.equal(
    resolveCollectionVisual({ name: "neuro_prompts" }).iconName,
    "Sparkles",
  );
  assert.equal(
    resolveCollectionVisual({ name: "neuro_prompt_shops" }).iconName,
    "Layers",
  );
  assert.equal(
    resolveCollectionVisual({ name: "ad_formats" }).iconName,
    "Megaphone",
  );
  // Explicit admin override wins over heuristic.
  assert.equal(
    resolveCollectionVisual({ name: "shops" }, { shops: "Rocket" }).iconName,
    "Rocket",
  );
});
