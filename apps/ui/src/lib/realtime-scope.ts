import type {
  PresenceScope,
  RealtimeConnectionState,
  RealtimeEvent,
} from "@asmblyr-collaborative/contracts";
import type { RealtimeConnection } from "@asmblyr-collaborative/sdk";
import { asmblyr } from "./asmblyr";

type Listener = (
  event: RealtimeEvent | null,
  state: RealtimeConnectionState,
) => void;
export type NotificationRealtimeSignal = {
  reason: "created" | "updated" | "removed" | "read" | "read_all" | "reconnect";
  notificationId?: string;
};
type NotificationListener = (signal: NotificationRealtimeSignal) => void;

const scopes = new Map<
  string,
  {
    listeners: Set<Listener>;
    close: () => void;
    locks?: RealtimeConnection["locks"];
    state: RealtimeConnectionState;
    presence: Extract<RealtimeEvent, { type: "presence.changed" }> | null;
  }
>();

const notificationListeners = new Set<NotificationListener>();
let fallbackUnsubscribe: (() => void) | null = null;
const fallbackScope: PresenceScope = { kind: "page", page: "/" };

function emitNotificationChange(signal: NotificationRealtimeSignal): void {
  for (const listener of notificationListeners) {
    listener(signal);
  }
}

function reconcileFallbackStream(): void {
  const hasRealScopes = [...scopes.keys()].some(
    (key) => key !== JSON.stringify(fallbackScope) || !fallbackUnsubscribe,
  );
  if (
    notificationListeners.size > 0 &&
    scopes.size === 0 &&
    !fallbackUnsubscribe
  ) {
    fallbackUnsubscribe = subscribeRealtime(fallbackScope, () => undefined);
    return;
  }
  if (
    (notificationListeners.size === 0 || hasRealScopes) &&
    fallbackUnsubscribe
  ) {
    const close = fallbackUnsubscribe;
    fallbackUnsubscribe = null;
    close();
  }
}

export function getRealtimeLocks(
  scope: PresenceScope,
): RealtimeConnection["locks"] | null {
  return scopes.get(JSON.stringify(scope))?.locks ?? null;
}

/** Subscribes to user-level notification invalidations over the active SSE stream. */
export function subscribeNotificationEvents(
  listener: NotificationListener,
): () => void {
  notificationListeners.add(listener);
  reconcileFallbackStream();
  return () => {
    notificationListeners.delete(listener);
    reconcileFallbackStream();
  };
}

/** One browser stream per scope, shared by presence, record editors, and notifications. */
export function subscribeRealtime(
  scope: PresenceScope,
  listener: Listener,
): () => void {
  const key = JSON.stringify(scope);
  let active = scopes.get(key);
  if (!active) {
    const connection = asmblyr.realtime.connect();
    const listeners = new Set<Listener>();
    let wasConnected = false;
    active = {
      listeners,
      locks: connection.locks,
      state: connection.state,
      presence: null,
      close: () => connection.close(),
    };
    const entry = active;
    const unsubscribe = connection.subscribe(scope, (event) => {
      if (event.type === "notifications.changed") {
        emitNotificationChange({
          reason: event.payload.reason,
          notificationId: event.payload.notificationId,
        });
        return;
      }
      if (event.type === "presence.changed") {
        entry.presence = event;
      }
      for (const subscriber of listeners) subscriber(event, entry.state);
    });
    const unsubscribeState = connection.onState((state) => {
      entry.state = state;
      if (state === "connected") {
        if (wasConnected) {
          emitNotificationChange({ reason: "reconnect" });
        }
        wasConnected = true;
      } else {
        entry.presence = null;
      }
      for (const subscriber of listeners) subscriber(null, state);
    });
    entry.close = () => {
      unsubscribeState();
      unsubscribe();
      connection.close();
    };
    scopes.set(key, entry);
  }
  active.listeners.add(listener);
  listener(active.presence, active.state);
  if (key !== JSON.stringify(fallbackScope) && fallbackUnsubscribe) {
    reconcileFallbackStream();
  }
  return () => {
    active.listeners.delete(listener);
    if (!active.listeners.size) {
      active.close();
      scopes.delete(key);
    }
    if (key !== JSON.stringify(fallbackScope)) {
      reconcileFallbackStream();
    }
  };
}
