import type { Knex } from "knex";
import { inboxTable } from "../repository.js";
import { deliveriesTable } from "./outbox.js";
import { pushSubscriptionsTable } from "./push-subscriptions.js";
import type {
  DeliveryJobRow,
  DeliveryNotificationRecord,
  NotificationChannelAdapter,
} from "./types.js";

const MAX_ATTEMPTS = 4;
const RETRY_DELAYS_SECONDS = [15, 60, 300];
const BATCH_SIZE = 20;

export class NotificationDeliveryWorker {
  private readonly adapters: Map<string, NotificationChannelAdapter>;
  private timer: ReturnType<typeof setInterval> | null = null;
  private draining = false;
  private stopped = false;

  constructor(
    private readonly db: Knex,
    adapters: readonly NotificationChannelAdapter[],
    private readonly onError?: (error: unknown) => void,
  ) {
    this.adapters = new Map(
      adapters.map((adapter) => [adapter.channel, adapter]),
    );
  }

  start(intervalMs = 5_000): void {
    if (this.timer || this.stopped) {
      return;
    }
    this.timer = setInterval(() => {
      void this.drainOnce().catch((error) => this.onError?.(error));
    }, intervalMs);
    this.timer.unref();
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  trigger(): void {
    if (this.stopped) {
      return;
    }
    void this.drainOnce().catch((error) => this.onError?.(error));
  }

  async drainOnce(): Promise<number> {
    if (this.draining || this.stopped) {
      return 0;
    }
    this.draining = true;
    let processed = 0;
    try {
      const jobs = await this.claimBatch();
      for (const job of jobs) {
        if (this.stopped) {
          break;
        }
        await this.processJob(job);
        processed += 1;
      }
      return processed;
    } finally {
      this.draining = false;
    }
  }

  private async claimBatch(): Promise<DeliveryJobRow[]> {
    return this.db.transaction(async (trx) => {
      const due = await trx<DeliveryJobRow>(deliveriesTable)
        .where({ status: "pending" })
        .where("next_attempt_at", "<=", trx.fn.now())
        .orderBy("next_attempt_at", "asc")
        .orderBy("id", "asc")
        .limit(BATCH_SIZE)
        .forUpdate()
        .skipLocked();

      if (!due.length) {
        return [];
      }

      const ids = due.map((row) => row.id);
      await trx(deliveriesTable)
        .whereIn("id", ids)
        .update({
          status: "processing",
          attempts: trx.raw("attempts + 1"),
        });

      return due.map((row) => ({
        ...row,
        status: "processing",
        attempts: row.attempts + 1,
      }));
    });
  }

  private async processJob(job: DeliveryJobRow): Promise<void> {
    const adapter = this.adapters.get(job.channel);
    if (!adapter) {
      await this.markFailed(job.id, `Unsupported channel "${job.channel}"`);
      return;
    }

    const notification = await this.db<DeliveryNotificationRecord>(
      `${inboxTable} as n`,
    )
      .join("asmblyr_collections as c", "c.id", "n.collection_id")
      .where("n.id", job.notification_id)
      .select(
        "n.id",
        "n.user_id",
        "n.source",
        "n.category",
        "n.title",
        "n.panel_id",
        "n.target_id",
        "c.name as collection",
        "c.display_name as collection_display_name",
        "n.item",
        "n.actor_name",
        "n.preview",
      )
      .first();

    if (!notification) {
      await this.db(deliveriesTable).where({ id: job.id }).delete();
      return;
    }

    const outcome = await adapter.deliver(this.db, job, notification);
    if (outcome.status === "sent") {
      await this.db(deliveriesTable).where({ id: job.id }).update({
        status: "sent",
        sent_at: this.db.fn.now(),
        last_error: null,
      });
      return;
    }

    if (outcome.status === "skipped") {
      await this.db(deliveriesTable).where({ id: job.id }).delete();
      return;
    }

    if (outcome.status === "retry" && job.attempts < MAX_ATTEMPTS) {
      const delaySeconds =
        RETRY_DELAYS_SECONDS[
          Math.min(job.attempts - 1, RETRY_DELAYS_SECONDS.length - 1)
        ];
      await this.db(deliveriesTable)
        .where({ id: job.id })
        .update({
          status: "pending",
          last_error: outcome.error.slice(0, 256),
          next_attempt_at: this.db.raw(`NOW() + make_interval(secs => ?)`, [
            delaySeconds,
          ]),
        });
      return;
    }

    if (
      outcome.status === "failed" &&
      outcome.removeTarget &&
      job.target_id &&
      job.channel === "web_push"
    ) {
      await this.db(pushSubscriptionsTable)
        .where({ id: job.target_id, user_id: job.user_id })
        .delete();
    }
    await this.markFailed(job.id, outcome.error);
  }

  private async markFailed(jobId: string, error: string): Promise<void> {
    await this.db(deliveriesTable)
      .where({ id: jobId })
      .update({ status: "failed", last_error: error.slice(0, 256) });
  }
}
