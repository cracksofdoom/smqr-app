/** Background jobs. BullMQ on Redis in production; InlineJobs runs handlers immediately (tests, scripts). */
import { Queue, type JobsOptions } from "bullmq";
import type { Redis } from "ioredis";

export type JobMap = {
  "webhook.process": { eventId: string };
  /** expiresAt (unix seconds): one-time codes are not sent once dead, so queue retries never deliver a useless code. */
  "notify.sms": { to: string; text: string; expiresAt?: number };
  "notify.push": { userId: string; title: string; body: string; data?: Record<string, string> };
  "payout.submit": { payoutId: string };
  "payment.reconcile": { paymentId: string };
};
export type JobName = keyof JobMap;
export type Handlers = { [K in JobName]: (data: JobMap[K]) => Promise<void> };

export interface Jobs {
  enqueue<K extends JobName>(name: K, data: JobMap[K], opts?: { delayMs?: number; jobId?: string }): Promise<void>;
  close(): Promise<void>;
}

export const QUEUE = "smqr";
export const DEFAULT_JOB_OPTS: JobsOptions = { attempts: 8, backoff: { type: "exponential", delay: 2000 }, removeOnComplete: 1000, removeOnFail: 5000 };

export class BullJobs implements Jobs {
  private q: Queue;
  constructor(connection: Redis) { this.q = new Queue(QUEUE, { connection }); }
  async enqueue<K extends JobName>(name: K, data: JobMap[K], opts?: { delayMs?: number; jobId?: string }) {
    await this.q.add(name, data, { ...DEFAULT_JOB_OPTS, delay: opts?.delayMs, jobId: opts?.jobId });
  }
  async close() { await this.q.close(); }
}

export class InlineJobs implements Jobs {
  handlers?: Handlers;
  readonly log: { name: JobName; data: unknown }[] = [];
  readonly failures: { name: JobName; error: string }[] = [];
  async enqueue<K extends JobName>(name: K, data: JobMap[K], opts?: { delayMs?: number }) {
    this.log.push({ name, data });
    if (opts?.delayMs) return; // delayed jobs (reconcile sweeps) are not run inline
    try {
      await this.handlers?.[name](data);
    } catch (e) {
      this.failures.push({ name, error: (e as Error).message }); // a queue would retry; the caller is not affected
    }
  }
  async close() {}
}
