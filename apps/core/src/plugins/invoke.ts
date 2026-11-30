import { H3Event } from "h3";
import {
  EndpointError,
  type AsmblyrContext,
  type EndpointLogger,
  type PluginInvoker,
} from "@asmblyr-collaborative/kit";
import type { Access } from "../permissions/access.js";
import type { PluginActions } from "./actions.js";
import { parseEndpointAction } from "./action-definition.js";
import { requireCapability } from "./capabilities.js";
import { parseEndpoint, type LoadedPlugin } from "./definition.js";

const MAX_PLUGIN_INVOKE_DEPTH = 3;
const PATH_SEGMENT_RE = /^[a-z0-9][a-z0-9_-]*$/;

export type BuildTargetPluginContext = (
  targetPlugin: LoadedPlugin,
  access: Access,
  runtime: {
    requestId: string;
    logger: EndpointLogger;
    callerPlugin: string;
    depth: number;
  },
) => Promise<AsmblyrContext>;

function normalizeInvokePath(namespace: string, rawPath: string): string {
  if (!/^[a-z][a-z0-9_]*$/.test(namespace)) {
    throw new EndpointError(
      400,
      "PLUGIN_INVOKE_INVALID",
      "Некорректный namespace целевого плагина",
    );
  }
  const trimmed = rawPath.replace(/^\/+/, "").replace(/\/+$/, "");
  if (!trimmed || trimmed.includes("?") || trimmed.includes("#")) {
    throw new EndpointError(
      400,
      "PLUGIN_INVOKE_INVALID",
      "Некорректный путь вызова плагина",
    );
  }
  const segments = trimmed.split("/");
  if (segments.some((segment) => !PATH_SEGMENT_RE.test(segment))) {
    throw new EndpointError(
      400,
      "PLUGIN_INVOKE_INVALID",
      "Недопустимые сегменты пути при межплагинном вызове",
    );
  }
  return `/${namespace}/${segments.join("/")}`;
}

export function createPluginInvoker(options: {
  plugins: readonly LoadedPlugin[];
  callerPlugin: LoadedPlugin;
  access: Access;
  requestId: string;
  logger: EndpointLogger;
  depth: number;
  actions?: PluginActions;
  buildTargetContext: BuildTargetPluginContext;
}): PluginInvoker | undefined {
  if (!options.callerPlugin.capabilities?.includes("plugins.invoke")) {
    return undefined;
  }

  const callerNamespace =
    options.callerPlugin.namespace ?? options.callerPlugin.name;

  return Object.freeze({
    async invoke<T = unknown>(
      namespace: string,
      rawPath: string,
      input: unknown = {},
    ): Promise<T> {
      requireCapability(options.callerPlugin, "plugins.invoke");

      if (options.depth >= MAX_PLUGIN_INVOKE_DEPTH) {
        throw new EndpointError(
          400,
          "PLUGIN_INVOKE_DEPTH_EXCEEDED",
          "Превышена максимальная глубина вложенных вызовов плагинов",
        );
      }

      const fullPath = normalizeInvokePath(namespace, rawPath);
      const targetPlugin = options.plugins.find(
        (entry) => entry.namespace === namespace,
      );
      if (!targetPlugin) {
        throw new EndpointError(
          404,
          "PLUGIN_NOT_FOUND",
          `Плагин ${namespace} не установлен`,
        );
      }

      const matched = targetPlugin.endpoints
        .map((route) => parseEndpoint(route, targetPlugin.name))
        .find(
          (endpoint) =>
            endpoint.method === "POST" && endpoint.path === fullPath,
        );
      if (!matched) {
        throw new EndpointError(
          404,
          "PLUGIN_ROUTE_NOT_FOUND",
          `Маршрут ${fullPath} не найден`,
        );
      }

      const action = parseEndpointAction(matched, targetPlugin.name);
      if (action) {
        if (!options.actions) {
          throw new EndpointError(
            500,
            "PLUGIN_ACTIONS_UNAVAILABLE",
            "Реестр действий плагинов недоступен",
          );
        }
        const executed = await options.actions.execute(
          options.access,
          namespace,
          action.id,
          input ?? {},
          AbortSignal.timeout(15_000),
          false,
          callerNamespace,
        );
        return executed.output as T;
      }

      const targetContext = await options.buildTargetContext(
        targetPlugin,
        options.access,
        {
          requestId: options.requestId,
          logger: options.logger,
          callerPlugin: callerNamespace,
          depth: options.depth + 1,
        },
      );

      const webRequest = new Request(`http://plugin.internal${fullPath}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(input ?? {}),
        signal: AbortSignal.timeout(15_000),
      });
      const event = new H3Event(webRequest, {
        asmblyr: targetContext,
        params: {},
      });
      const result = await matched.handler(event);
      if (result instanceof Response) {
        const text = await result.text();
        if (!result.ok) {
          throw new EndpointError(
            result.status,
            "PLUGIN_INVOKE_FAILED",
            text || "Ошибка целевого плагина",
          );
        }
        return (text ? JSON.parse(text) : undefined) as T;
      }
      return result as T;
    },
  });
}
