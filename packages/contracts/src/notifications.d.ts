import type { AdaptiveCard } from "./adaptive-card.js";

export type NotificationCategory =
  | "comment"
  | "mention"
  | "assignment"
  | "workflow"
  | "action"
  | "system";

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
