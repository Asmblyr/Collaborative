import assert from "node:assert/strict";
import test from "node:test";
import {
  executeQuickJsCalculation,
  SandboxExecutionError,
} from "../src/assistant/sandbox/quickjs.js";
import { sandboxToolDefinition } from "../src/assistant/sandbox/tool.js";
import { strictToolSchema } from "../src/assistant/tool-strict-schema.js";

test("sandboxToolDefinition satisfies OpenAI strict schema constraints", () => {
  assert.equal(strictToolSchema(sandboxToolDefinition.parameters), true);
});

test("executeQuickJsCalculation evaluates expressions, scripts, INPUT data, and bounded logs", async () => {
  const expr = await executeQuickJsCalculation({
    code: "INPUT.data.prices.reduce((a, b) => a + b, 0) * 1.2",
    input: { data: { prices: [100, 250, 50] }, table: null, document: null },
  });
  assert.equal(expr.ok, true);
  assert.equal(expr.result, 480);

  const script = await executeQuickJsCalculation({
    code: `
      const rows = INPUT.table.rows;
      const byRegion = {};
      for (const row of rows) {
        byRegion[row.Region] = (byRegion[row.Region] || 0) + row.Amount;
      }
      log("regions:", Object.keys(byRegion).length);
      return { total: rows.reduce((s, r) => s + r.Amount, 0), byRegion };
    `,
    input: {
      data: null,
      document: null,
      table: {
        rows: [
          { Region: "North", Amount: 120.5 },
          { Region: "South", Amount: 79.5 },
          { Region: "North", Amount: 50 },
        ],
      },
    },
  });
  assert.deepEqual(script.result, {
    total: 250,
    byRegion: { North: 170.5, South: 79.5 },
  });
  assert.deepEqual(script.logs, ["regions: 2"]);
});

test("executeQuickJsCalculation isolates host globals and has zero network/FS/process access", async () => {
  const probe = await executeQuickJsCalculation({
    code: `
      return {
        process: typeof process,
        require: typeof require,
        fetch: typeof fetch,
        Buffer: typeof Buffer,
        setTimeout: typeof setTimeout,
        WebAssembly: typeof WebAssembly,
        hasGlobalRaw: "__RAW_INPUT__" in globalThis,
        hasGlobalCode: "__USER_CODE__" in globalThis,
      };
    `,
    input: { data: null, table: null, document: null },
  });
  assert.deepEqual(probe.result, {
    process: "undefined",
    require: "undefined",
    fetch: "undefined",
    Buffer: "undefined",
    setTimeout: "undefined",
    WebAssembly: "undefined",
    hasGlobalRaw: false,
    hasGlobalCode: false,
  });
});

test("executeQuickJsCalculation deterministically terminates infinite loops, memory bombs, stack overflows, and oversized outputs", async () => {
  await assert.rejects(
    () =>
      executeQuickJsCalculation({
        code: "while (true) {}",
        input: { data: null, table: null, document: null },
        timeoutMs: 120,
      }),
    (error: unknown) =>
      error instanceof SandboxExecutionError &&
      error.code === "SANDBOX_TIMEOUT",
  );

  await assert.rejects(
    () =>
      executeQuickJsCalculation({
        code: `
          const items = Array.from({ length: 1_000_000 }, (_, i) => ({ a: i, b: i + 1 }));
          return items.length;
        `,
        input: { data: null, table: null, document: null },
        memoryLimitBytes: 4 * 1024 * 1024,
      }),
    (error: unknown) =>
      error instanceof SandboxExecutionError &&
      error.code === "SANDBOX_MEMORY_LIMIT",
  );

  await assert.rejects(
    () =>
      executeQuickJsCalculation({
        code: "function recurse(n) { return recurse(n + 1); } return recurse(0);",
        input: { data: null, table: null, document: null },
      }),
    (error: unknown) =>
      error instanceof SandboxExecutionError &&
      error.code === "SANDBOX_MEMORY_LIMIT",
  );

  await assert.rejects(
    () =>
      executeQuickJsCalculation({
        code: '"a".repeat(40000)',
        input: { data: null, table: null, document: null },
      }),
    (error: unknown) =>
      error instanceof SandboxExecutionError &&
      error.code === "SANDBOX_OUTPUT_LIMIT",
  );
});
