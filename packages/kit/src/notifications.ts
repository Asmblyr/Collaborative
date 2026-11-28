import type {
  AdaptiveCard,
  NotificationCategory,
} from "@asmblyr-collaborative/contracts";

/** Request-bound inbox events. Core chooses recipients from record subscriptions and verified mentions. */
export interface NotificationRecord {
  collection: string;
  item: string;
}

export type NotificationAudience =
  | "subscribers"
  | "mentions"
  | "subscribers_and_mentions";

export interface NotificationActionBinding {
  method: "POST" | "PUT" | "PATCH";
  /** Relative path within the owning plugin's namespace, e.g. "/approvals/1/decision". */
  path: string;
  /** Server-bound data merged into the action payload; never editable by the client. */
  data?: Record<string, unknown>;
  /** Automatically mark the notification as read after a 2xx response. Defaults to true. */
  markReadOnSuccess?: boolean;
}

export interface RecordNotificationInput extends NotificationRecord {
  eventId: string;
  panelId?: string;
  targetId?: string;
  category?: NotificationCategory;
  title?: string;
  /** Plain text excerpt (<= 300 chars); always required as fallback. */
  preview: string;
  /** Optional safe Adaptive Card v1.5 payload validated by Core. */
  card?: AdaptiveCard;
  /** Server-side action bindings keyed by Action.Execute id. */
  actionBindings?: Record<string, NotificationActionBinding>;
  /** Recipient selection mode; defaults to "subscribers". */
  audience?: NotificationAudience;
  /** Up to 20 user UUIDs to notify if active and authorized to read the record. */
  mentionUserIds?: string[];
}

export interface RecordNotificationUpdate {
  preview?: string;
  title?: string | null;
  card?: AdaptiveCard | null;
  actionBindings?: Record<string, NotificationActionBinding> | null;
}

/** Transactional subset available in HookContext for plugins with notifications capability. */
export interface HookNotifications {
  publish(input: RecordNotificationInput): Promise<void>;
  update(
    eventId: string,
    previewOrPatch: string | RecordNotificationUpdate,
  ): Promise<void>;
  remove(eventId: string): Promise<void>;
}

/** Requires the notifications capability. Not available to model handlers. */
export interface RecordNotifications extends HookNotifications {
  following(target: NotificationRecord): Promise<boolean>;
  follow(target: NotificationRecord, enabled: boolean): Promise<void>;
  /** Auto-follows the human author unless explicitly muted; never notifies themself. */
  publish(input: RecordNotificationInput): Promise<void>;
  /** Refresh plain-text excerpt, title, card, or action bindings without delivering a new event. */
  update(
    eventId: string,
    previewOrPatch: string | RecordNotificationUpdate,
  ): Promise<void>;
  /** Remove an event owned by this plugin, e.g. when its comment is deleted. */
  remove(eventId: string): Promise<void>;
}
