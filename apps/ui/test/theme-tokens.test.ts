import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { defaultThemeStyle } from "../src/lib/default-style.ts";

const css = readFileSync(
  new URL("../src/styles/themes.css", import.meta.url),
  "utf8",
);

function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  assert.notEqual(start, -1, `${selector} block missing`);
  const body = css.slice(css.indexOf("{", start) + 1, css.indexOf("}", start));
  return Object.fromEntries(
    [...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]]),
  );
}

function luminance(hex: string): number {
  const channel = (offset: number) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const statuses = ["ok", "warn", "crit", "info"] as const;

test("status tokens meet 5:1 in light and dark", () => {
  for (const [selector, card] of [
    [":root", "#ffffff"],
    [".dark", "#151822"],
  ] as const) {
    const tokens = block(selector);
    for (const status of statuses) {
      for (const suffix of ["", "-fg", "-bg", "-border"]) {
        assert.ok(tokens[`--status-${status}${suffix}`], `${status}${suffix}`);
      }
      const solid = tokens[`--status-${status}`];
      const fg = tokens[`--status-${status}-fg`];
      const bg = tokens[`--status-${status}-bg`];
      assert.ok(contrast(fg, bg) >= 5, `${selector} ${status} fg/bg`);
      assert.ok(contrast(solid, card) >= 5, `${selector} ${status} on card`);
      assert.ok(contrast(solid, bg) >= 5, `${selector} ${status} on bg`);
    }
    assert.notEqual(tokens["--status-warn"], tokens["--status-info"]);
  }
});

test("cobalt preset defines layered surfaces and accessible primaries", () => {
  const light = block(':root[data-style="cobalt"]');
  const dark = block('.dark[data-style="cobalt"]');
  assert.equal(light["--primary"], "#2447f9");
  assert.ok(contrast(light["--primary"], light["--primary-foreground"]) >= 5);
  assert.deepEqual(
    [dark["--background"], dark["--card"], dark["--popover"], dark["--border"]],
    ["#0d0e12", "#151822", "#1d2130", "#272a34"],
  );
  assert.equal(dark["--primary"], "#5b7cff");
  assert.ok(contrast(dark["--primary"], dark["--primary-foreground"]) >= 5);
  for (let index = 1; index <= 5; index += 1) {
    assert.ok(light[`--chart-${index}`] && dark[`--chart-${index}`]);
  }
});

test("default style falls back to neutral unless a known preset is set", () => {
  assert.equal(defaultThemeStyle({}), "neutral");
  assert.equal(
    defaultThemeStyle({ ASMBLYR_DEFAULT_STYLE: "bogus" }),
    "neutral",
  );
  assert.equal(
    defaultThemeStyle({ ASMBLYR_DEFAULT_STYLE: " Cobalt " }),
    "cobalt",
  );
});
