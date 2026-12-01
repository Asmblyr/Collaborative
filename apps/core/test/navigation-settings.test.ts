import assert from "node:assert/strict";
import test from "node:test";
import {
  normalizeStoredNavigationSettings,
  parseNavigationSettings,
} from "../src/settings/navigation.js";

test("parseNavigationSettings applies defaults and normalizes valid overrides", () => {
  const defaults = parseNavigationSettings({});
  assert.deepEqual(defaults, {
    extensionMode: "switcher",
    iconStyle: "tinted",
    extensions: {},
    collectionIcons: {},
  });

  const parsed = parseNavigationSettings({
    extensionMode: "topbar",
    iconStyle: "mono",
    extensions: {
      "/extensions/ops/overview": {
        placement: "launcher",
        order: 10,
        label: "  Operations  ",
        icon: "Activity",
        workspaces: ["ws-1", "ws-1", " ws-2 "],
      },
      "/extensions/util/debug": {
        placement: "hidden",
      },
      "/extensions/clean/default-only": {
        placement: "default",
        label: "   ",
        icon: null,
        workspaces: [],
      },
    },
    collectionIcons: {
      orders: "ShoppingCart",
      empty_clear: "",
    },
  });

  assert.equal(parsed.extensionMode, "topbar");
  assert.equal(parsed.iconStyle, "mono");
  assert.deepEqual(parsed.extensions, {
    "/extensions/ops/overview": {
      placement: "launcher",
      order: 10,
      label: "Operations",
      icon: "Activity",
      workspaces: ["ws-1", "ws-2"],
    },
    "/extensions/util/debug": {
      placement: "hidden",
    },
  });
  assert.deepEqual(parsed.collectionIcons, {
    orders: "ShoppingCart",
  });
});

test("parseNavigationSettings rejects invalid modes, hrefs, icons, and control characters", () => {
  assert.throws(() => parseNavigationSettings({ extensionMode: "invalid" }));
  assert.throws(() => parseNavigationSettings({ iconStyle: "neon" }));
  assert.throws(() =>
    parseNavigationSettings({
      extensions: { "/items/orders": { placement: "topbar" } },
    }),
  );
  assert.throws(() =>
    parseNavigationSettings({
      extensions: { "/extensions/ops/home": { icon: "../bad" } },
    }),
  );
  assert.throws(() =>
    parseNavigationSettings({
      extensions: { "/extensions/ops/home": { label: "bad\nlabel" } },
    }),
  );
  assert.throws(() =>
    parseNavigationSettings({
      collectionIcons: { "bad name": "Store" },
    }),
  );
});

test("normalizeStoredNavigationSettings recovers safely from corrupted stored payloads", () => {
  assert.deepEqual(normalizeStoredNavigationSettings(null), {
    extensionMode: "switcher",
    iconStyle: "tinted",
    extensions: {},
    collectionIcons: {},
  });
  assert.deepEqual(
    normalizeStoredNavigationSettings({ extensionMode: "broken" }),
    {
      extensionMode: "switcher",
      iconStyle: "tinted",
      extensions: {},
      collectionIcons: {},
    },
  );
});
