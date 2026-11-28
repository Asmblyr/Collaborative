import type { AdaptiveCard } from "./adaptive-card.js";

export type NotificationCategory =
  | "comment"
  | "mention"
  | "assignment"
  | "workflow"
  | "action"
  | "system";

export type NotificationChannel = "web_push";

export declare const notificationCategories: readonly NotificationCategory[];
export declare function isNotificationCategory(
  value: unknown,
): value is NotificationCategory;

export interface NotificationItem {
  id: string;
  source: string;
  category: NotificationCategory;
  title: string | null;
  panelId: string | null;
  targetId: string | null;
  collection: string;
  collectionDisplayName: string | null;
  item: string;
  itemLabel: string | null;
  actorId: string | null;
  actorName: string | null;
  preview: string;
  card: AdaptiveCard | null;
  createdAt: string;
  readAt: string | null;
}

export interface NotificationListOptions {
  limit?: number;
  unreadOnly?: boolean;
  category?: NotificationCategory;
  source?: string;
}

export interface NotificationReadAllInput {
  before: string;
  source?: string;
  category?: NotificationCategory;
}

export interface NotificationResult {
  data: NotificationItem[];
  unread: number;
  total: number;
  /** Server snapshot boundary for marking all current notifications read. */
  readBefore: string;
}

export interface NotificationActionRequest {
  inputs?: Record<string, unknown>;
}

export interface NotificationActionResult {
  status: "ok";
  message?: string;
  notification: NotificationItem | null;
}

export type NotificationCategoryPreferences = Record<
  NotificationCategory,
  boolean
>;

export interface NotificationPreferences {
  webPushEnabled: boolean;
  browserAlertsEnabled: boolean;
  hidePreview: boolean;
  categories: NotificationCategoryPreferences;
}

export interface NotificationPreferencesPatch {
  webPushEnabled?: boolean;
  browserAlertsEnabled?: boolean;
  hidePreview?: boolean;
  categories?: Partial<NotificationCategoryPreferences>;
}

export interface PushConfigResult {
  supported: boolean;
  vapidPublicKey: string;
}

export interface PushSubscriptionInput {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  deviceLabel?: string;
}

export interface PushSubscriptionSummary {
  id: string;
  deviceLabel: string | null;
  endpointOrigin: string;
  createdAt: string;
  lastUsedAt: string | null;
  lastError: string | null;
}

export interface PushSubscriptionListResult {
  data: PushSubscriptionSummary[];
}

export interface PushTestResult {
  sent: number;
  failed: number;
  removed: number;
}
