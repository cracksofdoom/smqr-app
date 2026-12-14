/**
 * Provider callbacks. The HTTP handler authenticates, stores, de-duplicates and enqueues, then answers 200
 * quickly. The job re-reads status from the provider before it changes any balance.
 */
import type { Deps } from "../deps.js";
import type { WebhookEvent } from "../providers/types.js";
import { settleCollection } from "./payments.js";
import { settlePayout } from "./payouts.js";

export type IngestResult = "accepted" | "duplicate" | "ignored";

export async function ingestEvent(d: Deps, ev: WebhookEvent, body: unknown): Promise<IngestResult> {
  const r = await d.db.query<{ id: string }>(
    `INSERT INTO webhook_events (provider, event_key, event_type, body) VALUES ($1,$2,$3,$4)
     ON CONFLICT (provider, event_key) DO NOTHING RETURNING id`, [d.provider.name, ev.dedupeKey, ev.type, JSON.stringify(body)]);
  if (!r.rows[0]) {
    // Repeat delivery. If the first one could not be settled yet (provider still pending), try again now.
    const prior = await d.db.query<{ id: string }>("SELECT id FROM webhook_events WHERE provider=$1 AND event_key=$2 AND processed_at IS NULL", [d.provider.name, ev.dedupeKey]);
    if (prior.rows[0]) await d.jobs.enqueue("webhook.process", { eventId: prior.rows[0].id }, { jobId: `wh-${prior.rows[0].id}-${Date.now()}` });
    return "duplicate";
  }
  await d.jobs.enqueue("webhook.process", { eventId: r.rows[0].id }, { jobId: `wh-${r.rows[0].id}` });
  return "accepted";
}

export async function processEvent(d: Deps, eventId: string): Promise<void> {
  const row = (await d.db.query("SELECT * FROM webhook_events WHERE id=$1", [eventId])).rows[0];
  if (!row || row.processed_at) return;
  const ev = d.provider.parseWebhook(row.body) ?? (row.body as WebhookEvent);
  let outcome: string;
  if (ev.kind === "collection") outcome = await settleCollection(d, ev.reference, ev.providerTxnId);
  else outcome = await settlePayout(d, ev.reference, ev.providerTxnId);
  if (outcome === "pending") throw new Error("provider still reports pending; retry later");
  await d.db.query("UPDATE webhook_events SET processed_at=now(), outcome=$2 WHERE id=$1", [eventId, outcome]);
}
