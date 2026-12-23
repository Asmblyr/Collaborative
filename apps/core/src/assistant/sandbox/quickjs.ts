import { getQuickJS, type QuickJSWASMModule } from "quickjs-emscripten";

export const SANDBOX_MEMORY_LIMIT_BYTES = 32 * 1024 * 1024;
// Keep strictly below V8/Emscripten WASM native stack limit so QuickJS catches stack overflow cleanly.
export const SANDBOX_STACK_LIMIT_BYTES = 128 * 1024;
export const SANDBOX_TIMEOUT_MS = 2_000;
export const SANDBOX_MAX_CODE_CHARS = 8_000;
export const SANDBOX_MAX_INPUT_BYTES = 2 * 1024 * 1024;
export const SANDBOX_MAX_OUTPUT_CHARS = 32_000;
export const SANDBOX_MAX_LOGS = 20;
export const SANDBOX_MAX_LOG_LINE_CHARS = 400;

export interface SandboxExecutionResult {
  ok: true;
  result: unknown;
  logs: string[];
  durationMs: number;
}

export class SandboxExecutionError extends Error {
  constructor(
    readonly code:
      | "SANDBOX_INVALID_INPUT"
      | "SANDBOX_TIMEOUT"
      | "SANDBOX_MEMORY_LIMIT"
      | "SANDBOX_OUTPUT_LIMIT"
      | "SANDBOX_RUNTIME_ERROR",
    message: string,
    readonly hint: string,
  ) {
    super(message);
  }
}

let quickjsPromise: Promise<QuickJSWASMModule> | null = null;

function loadQuickJS(): Promise<QuickJSWASMModule> {
  quickjsPromise ??= getQuickJS();
  return quickjsPromise;
}

export async function executeQuickJsCalculation(params: {
  code: string;
  input: Record<string, unknown>;
  timeoutMs?: number;
  memoryLimitBytes?: number;
  signal?: AbortSignal;
}): Promise<SandboxExecutionResult> {
  const code = params.code.trim();
  if (!code || code.length > SANDBOX_MAX_CODE_CHARS || code.includes("\0")) {
    throw new SandboxExecutionError(
      "SANDBOX_INVALID_INPUT",
      `Expected JavaScript code between 1 and ${SANDBOX_MAX_CODE_CHARS} characters.`,
      "Provide a concise pure JavaScript expression or script returning a JSON-serializable result.",
    );
  }

  let inputJson: string;
  try {
    inputJson = JSON.stringify(params.input);
  } catch {
    throw new SandboxExecutionError(
      "SANDBOX_INVALID_INPUT",
      "Input payload is not JSON-serializable.",
      "Pass plain JSON values in dataJson.",
    );
  }
  if (Buffer.byteLength(inputJson) > SANDBOX_MAX_INPUT_BYTES) {
    throw new SandboxExecutionError(
      "SANDBOX_INVALID_INPUT",
      "Input payload exceeds the 2 MB sandbox limit.",
      "Filter the dataset before passing it into run_calculation.",
    );
  }

  params.signal?.throwIfAborted();
  const startedAt = performance.now();
  const timeoutMs = Math.min(
    Math.max(50, params.timeoutMs ?? SANDBOX_TIMEOUT_MS),
    SANDBOX_TIMEOUT_MS,
  );
  const memoryLimitBytes = Math.min(
    Math.max(
      1024 * 1024,
      params.memoryLimitBytes ?? SANDBOX_MEMORY_LIMIT_BYTES,
    ),
    SANDBOX_MEMORY_LIMIT_BYTES,
  );

  const QuickJS = await loadQuickJS();
  const runtime = QuickJS.newRuntime();
  runtime.setMemoryLimit(memoryLimitBytes);
  runtime.setMaxStackSize(SANDBOX_STACK_LIMIT_BYTES);

  let timedOut = false;
  const deadline = Date.now() + timeoutMs;
  runtime.setInterruptHandler(() => {
    if (params.signal?.aborted) {
      return true;
    }
    if (Date.now() > deadline) {
      timedOut = true;
      return true;
    }
    return false;
  });

  const vm = runtime.newContext();
  const logs: string[] = [];

  try {
    const logFn = vm.newFunction("log", (...argHandles) => {
      if (logs.length >= SANDBOX_MAX_LOGS) {
        return;
      }
      const line = argHandles
        .map((handle) => {
          const dumped = vm.dump(handle);
          if (typeof dumped === "string") {
            return dumped;
          }
          try {
            return JSON.stringify(dumped);
          } catch {
            return String(dumped);
          }
        })
        .join(" ")
        .slice(0, SANDBOX_MAX_LOG_LINE_CHARS);
      logs.push(line);
    });
    vm.setProp(vm.global, "log", logFn);
    logFn.dispose();

    const inputHandle = vm.newString(inputJson);
    vm.setProp(vm.global, "__RAW_INPUT__", inputHandle);
    inputHandle.dispose();

    const codeHandle = vm.newString(code);
    vm.setProp(vm.global, "__USER_CODE__", codeHandle);
    codeHandle.dispose();

    const harness = `
      (function () {
        "use strict";
        const INPUT = JSON.parse(__RAW_INPUT__);
        delete globalThis.__RAW_INPUT__;
        const userCode = __USER_CODE__;
        delete globalThis.__USER_CODE__;

        let fn;
        try {
          fn = new Function("INPUT", "log", '"use strict"; return (\\n' + userCode + '\\n);');
        } catch (_exprErr) {
          fn = new Function("INPUT", "log", '"use strict";\\n' + userCode);
        }
        const value = fn(INPUT, log);
        if (value === undefined) {
          return "null";
        }
        const encoded = JSON.stringify(value);
        if (encoded === undefined) {
          throw new TypeError("Result is not JSON-serializable");
        }
        return encoded;
      })();
    `;

    const evalResult = vm.evalCode(harness, "sandbox.js");
    // Clear deadline & tight memory limit before inspecting/dumping any result or error handles.
    runtime.removeInterruptHandler();
    runtime.setMemoryLimit(-1);

    if (evalResult.error) {
      let dumpedError: unknown;
      try {
        dumpedError = vm.dump(evalResult.error);
      } finally {
        evalResult.error.dispose();
      }
      params.signal?.throwIfAborted();
      if (timedOut) {
        throw new SandboxExecutionError(
          "SANDBOX_TIMEOUT",
          `Calculation exceeded the ${timeoutMs} ms execution limit.`,
          "Simplify loops or reduce data volume before running calculations.",
        );
      }
      const errorMessage =
        dumpedError &&
        typeof dumpedError === "object" &&
        "message" in dumpedError &&
        typeof dumpedError.message === "string"
          ? dumpedError.message
          : String(dumpedError);
      const errorName =
        dumpedError &&
        typeof dumpedError === "object" &&
        "name" in dumpedError &&
        typeof dumpedError.name === "string"
          ? dumpedError.name
          : "Error";
      if (
        /out of memory/i.test(errorMessage) ||
        /stack overflow/i.test(errorMessage) ||
        /maximum call stack/i.test(errorMessage)
      ) {
        throw new SandboxExecutionError(
          "SANDBOX_MEMORY_LIMIT",
          "Calculation exceeded the sandbox memory or stack limit (32 MB RAM / 128 KB stack).",
          "Avoid allocating very large intermediate arrays or deep recursion.",
        );
      }
      if (/interrupted/i.test(errorMessage)) {
        throw new SandboxExecutionError(
          "SANDBOX_TIMEOUT",
          `Calculation exceeded the ${timeoutMs} ms execution limit.`,
          "Simplify loops or reduce data volume before running calculations.",
        );
      }
      throw new SandboxExecutionError(
        "SANDBOX_RUNTIME_ERROR",
        `${errorName}: ${errorMessage}`.slice(0, 400),
        "Fix the JavaScript expression/script and ensure it returns a plain JSON value.",
      );
    }

    let encodedResult: string;
    try {
      encodedResult = vm.getString(evalResult.value);
    } finally {
      evalResult.value.dispose();
    }
    if (encodedResult.length > SANDBOX_MAX_OUTPUT_CHARS) {
      throw new SandboxExecutionError(
        "SANDBOX_OUTPUT_LIMIT",
        `Calculation output (${encodedResult.length} chars) exceeds the ${SANDBOX_MAX_OUTPUT_CHARS} char limit.`,
        "Return aggregated summary numbers or a bounded subset of rows instead of the entire dataset.",
      );
    }

    return {
      ok: true,
      result: JSON.parse(encodedResult) as unknown,
      logs,
      durationMs: Math.max(0, Math.round(performance.now() - startedAt)),
    };
  } finally {
    try {
      vm.dispose();
      runtime.dispose();
    } catch {
      // If the WASM instance ever aborted unexpectedly, drop the cached module so future calls recover cleanly.
      quickjsPromise = null;
    }
  }
}
