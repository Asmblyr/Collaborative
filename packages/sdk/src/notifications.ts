import type {
  NotificationActionResult,
  NotificationListOptions,
  NotificationReadAllInput,
  NotificationResult,
} from "@asmblyr-collaborative/contracts";
import type { RequestOptions } from "./options.js";
import type { Transport } from "./transport.js";

export interface NotificationsClient {
  list(
    options?: number | NotificationListOptions,
    request?: RequestOptions,
  ): Promise<NotificationResult>;
  read(id: string, request?: RequestOptions): Promise<void>;
  readAll(
    beforeOrInput: string | NotificationReadAllInput,
    request?: RequestOptions,
  ): Promise<void>;
  executeAction(
    id: string,
    actionId: string,
    inputs?: Record<string, unknown>,
    request?: RequestOptions,
  ): Promise<NotificationActionResult>;
}

export function createNotificationsClient(
  transport: Transport,
): NotificationsClient {
  return {
    list: (options = 50, request) => {
      const normalized: NotificationListOptions =
        typeof options === "number" ? { limit: options } : options;
      const query = new URLSearchParams({
        limit: String(normalized.limit ?? 50),
      });
      if (normalized.unreadOnly) {
        query.set("unreadOnly", "true");
      }
      if (normalized.category) {
        query.set("category", normalized.category);
      }
      if (normalized.source) {
        query.set("source", normalized.source);
      }
      return transport.get("/notifications", query, request);
    },
    read: (id, request) =>
      transport.write(
        "POST",
        `/notifications/${encodeURIComponent(id)}/read`,
        {},
        request,
      ),
    readAll: (beforeOrInput, request) => {
      const body: NotificationReadAllInput =
        typeof beforeOrInput === "string"
          ? { before: beforeOrInput }
          : beforeOrInput;
      return transport.write("POST", "/notifications/read-all", body, request);
    },
    executeAction: (id, actionId, inputs, request) =>
      transport.write(
        "POST",
        `/notifications/${encodeURIComponent(id)}/actions/${encodeURIComponent(actionId)}`,
        inputs ? { inputs } : {},
        request,
      ),
  };
}
