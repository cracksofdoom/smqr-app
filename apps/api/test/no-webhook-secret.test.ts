/**
 * MarzPay without webhook signing (MARZPAY_WEBHOOK_SECRET unset). Callbacks are hints only: money moves
 * only after the MarzPay API, called with our credentials, says the transaction for this payment completed
 * with the right amount.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { makeHarness, webhookBody, type Harness } from "./harness.js";

let h: Harness;
let shop: Awaited<ReturnType<Harness["merchant"]>>;
let payer: { token: string };
const PAYER = "+256772555301";
const unsigned = { "content-type": "application/json" } as Record<string, string>;

beforeAll(async () => {
  h = await makeHarness({ webhookSecret: null });
  shop = await h.merchant("+256772000400", "Mukasa Grocery", { lat: 0.3337, lon: 32.5717, area: "Wandegeya" });
  payer = await h.login(PAYER);
});
afterAll(async () => { await h?.close(); });

const journal = async (id: string) => (await h.db.query("SELECT count(*)::int AS n FROM journal_entries WHERE payment_id=$1", [id])).rows[0].n;
const status = async (id: string) => (await h.db.query("SELECT status FROM payments WHERE id=$1", [id])).rows[0].status;

describe("no webhook secret", () => {
  it("starts and completes a payment once MarzPay confirms it", async () => {
    const c = await h.dynamicCode(shop.token, shop.tillId, 15000);
    const p = (await h.pay(payer.token, { payload: c.payload, payerPhone: PAYER })).json();
    const t = h.marz.byReference(p.id);
    // Unsigned "completed" callback while MarzPay still says processing: nothing posted.
    const early = await h.deliver(webhookBody("collection", "completed", t), unsigned);
    expect(early.statusCode).toBe(200);
    expect(await status(p.id)).toBe("pending");
    expect(await journal(p.id)).toBe(0);
    // Real completion.
    t.status = "completed";
    await h.deliver(webhookBody("collection", "completed", t), unsigned); // MarzPay redelivers
    expect(await status(p.id)).toBe("succeeded");
    expect(await journal(p.id)).toBe(1);
  });

  it("T11 without a secret: a forged callback naming someone else's completed transaction moves no money", async () => {
    // Attacker's own genuine, completed MarzPay transaction for the same amount.
    const other = { uuid: randomUUID(), reference: randomUUID(), amount: 20000, status: "completed", phone: "+256772999999", kind: "collection" as const };
    h.marz.txns.set(other.uuid, other);
    const c = await h.dynamicCode(shop.token, shop.tillId, 20000);
    const p = (await h.pay(payer.token, { payload: c.payload, payerPhone: PAYER })).json();
    const forged = webhookBody("collection", "completed", { uuid: other.uuid, reference: p.id, amount: 20000 });
    await h.deliver(forged, unsigned);
    expect(await status(p.id)).toBe("pending");
    expect(await journal(p.id)).toBe(0);
  });

  it("a forged callback for an unknown transaction is ignored", async () => {
    const c = await h.dynamicCode(shop.token, shop.tillId, 9000);
    const p = (await h.pay(payer.token, { payload: c.payload, payerPhone: PAYER })).json();
    await h.deliver(webhookBody("collection", "completed", { uuid: randomUUID(), reference: p.id, amount: 9000 }), unsigned);
    expect(await status(p.id)).toBe("pending");
  });

  it("the reconcile poller completes a payment when no webhook ever arrives", async () => {
    const c = await h.dynamicCode(shop.token, shop.tillId, 7000);
    const p = (await h.pay(payer.token, { payload: c.payload, payerPhone: PAYER })).json();
    h.marz.byReference(p.id).status = "completed";
    await h.jobs.handlers!["payment.reconcile"]({ paymentId: p.id });
    expect(await status(p.id)).toBe("succeeded");
    expect(await h.ledgerBalanced()).toBe(true);
  });
});
