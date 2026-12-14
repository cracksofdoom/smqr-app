/**
 * In-memory provider for local development and demos. Never allowed in production (see config.ts).
 * Every collection succeeds after a short delay unless the amount ends in 13, which fails.
 */
import { randomUUID } from "node:crypto";
import type { CollectRequest, DisburseRequest, PaymentProvider, ProviderTxn, WebhookEvent } from "./types.js";

export class FakeProvider implements PaymentProvider {
  readonly name = "fake" as const;
  private txns = new Map<string, ProviderTxn & { kind: "collection" | "disbursement" }>();
  constructor(private readonly onEvent?: (e: WebhookEvent) => void, private readonly delayMs = 1500) {}

  private start(kind: "collection" | "disbursement", r: CollectRequest | DisburseRequest): ProviderTxn {
    const t = { kind, providerTxnId: randomUUID(), reference: r.reference, status: "pending" as const, amount: r.amount, currency: "UGX" };
    this.txns.set(t.providerTxnId, t);
    setTimeout(() => {
      const status = String(r.amount).endsWith("13") ? "failed" : "completed";
      this.txns.set(t.providerTxnId, { ...t, status });
      this.onEvent?.({ kind, type: `${kind}.${status}`, status, reference: r.reference, providerTxnId: t.providerTxnId, amount: r.amount, dedupeKey: `${kind}.${status}:${t.providerTxnId}` });
    }, this.delayMs).unref();
    return t;
  }
  async collect(r: CollectRequest) { return this.start("collection", r); }
  async disburse(r: DisburseRequest) { return this.start("disbursement", r); }
  async getCollection(id: string) { return this.get(id); }
  async getDisbursement(id: string) { return this.get(id); }
  private get(id: string): ProviderTxn {
    const t = this.txns.get(id);
    if (!t) throw new Error("unknown transaction");
    return t;
  }
  verifyWebhook() { return false; } // fake events are delivered in-process, never over HTTP
  parseWebhook() { return null; }
}
