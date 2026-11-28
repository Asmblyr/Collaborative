import type { Knex } from "knex";
import type { NotificationCategory } from "@asmblyr-collaborative/contracts";

export interface DeliveryJobRow {
  id: string;
  notification_id: string;
  user_id: string;
  channel: string;
  target_id: string | null;
  status: "pending" | "processing" | "sent" | "failed";
  attempts: number;
  next_attempt_at: Date;
  last_error: string | null;
  created_at: Date;
  sent_at: Date | null;
}

export interface DeliveryNotificationRecord {
  id: string;
  user_id: string;
  source: string;
  category: NotificationCategory;
  title: string | null;
  panel_id: string | null;
  target_id: string | null;
  collection: string;
  collection_display_name: string | null;
  item: string;
  actor_name: string | null;
  preview: string;
}

export type DeliveryOutcome =
  | { status: "sent" }
  | { status: "skipped" }
  | { status: "retry"; error: string }
  | { status: "failed"; error: string; removeTarget?: boolean };

export interface NotificationChannelAdapter {
  readonly channel: string;
  deliver(
    db: Knex,
    job: DeliveryJobRow,
    notification: DeliveryNotificationRecord,
  ): Promise<DeliveryOutcome>;
}

export interface PushHttpRequest {
  url: string;
  headers: Record<string, string>;
  body: Uint8Array;
}

export interface PushHttpResponse {
  status: number;
  statusText?: string;
}

export type PushHttpTransport = (
  request: PushHttpRequest,
) => Promise<PushHttpResponse>;
