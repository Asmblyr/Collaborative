import type {
  NotificationActionResult,
  NotificationListOptions,
  NotificationPreferences,
  NotificationPreferencesPatch,
  NotificationReadAllInput,
  NotificationResult,
  PushConfigResult,
  PushSubscriptionInput,
  PushSubscriptionListResult,
  PushSubscriptionSummary,
  PushTestResult,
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
  getPreferences(request?: RequestOptions): Promise<NotificationPreferences>;
  updatePreferences(
    patch: NotificationPreferencesPatch,
    request?: RequestOptions,
  ): Promise<NotificationPreferences>;
  pushConfig(request?: RequestOptions): Promise<PushConfigResult>;
  listPushSubscriptions(
    request?: RequestOptions,
  ): Promise<PushSubscriptionListResult>;
  subscribePush(
    input: PushSubscriptionInput,
    request?: RequestOptions,
  ): Promise<{ data: PushSubscriptionSummary }>;
  unsubscribePush(id: string, request?: RequestOptions): Promise<void>;
  testPush(
    subscriptionId?: string,
    request?: RequestOptions,
  ): Promise<PushTestResult>;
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
    getPreferences: (request) =>
      transport.get("/notifications/preferences", undefined, request),
    updatePreferences: (patch, request) =>
      transport.write("PUT", "/notifications/preferences", patch, request),
    pushConfig: (request) =>
      transport.get("/notifications/push/config", undefined, request),
    listPushSubscriptions: (request) =>
      transport.get("/notifications/push/subscriptions", undefined, request),
    subscribePush: (input, request) =>
      transport.write(
        "POST",
        "/notifications/push/subscriptions",
        input,
        request,
      ),
    unsubscribePush: (id, request) =>
      transport.write(
        "DELETE",
        `/notifications/push/subscriptions/${encodeURIComponent(id)}`,
        undefined,
        request,
      ),
    testPush: (subscriptionId, request) =>
      transport.write(
        "POST",
        "/notifications/push/test",
        subscriptionId ? { subscriptionId } : {},
        request,
      ),
  };
}
