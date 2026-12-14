/** Merchant settlement to their mobile money number via the provider's disbursement API. */
import type { Deps } from "../deps.js";
import { withTx } from "../db/pool.js";
import { notFound, unprocessable } from "../lib/errors.js";
import { ProviderError } from "../providers/types.js";
import { account, balance, postPayoutReserve, postPayoutReversed, postPayoutSettled } from "./ledger.js";
import { audit } from "./payments.js";

/**
 * Available = merchant_payable credit balance, minus funds still inside the new-merchant hold window
 * (check 5: first 30 days, settlement waits 24 h so stolen money can be returned).
 */
export async function availableBalance(d: Deps, merchantId: string, tx?: import("../db/pool.js").Tx) {
  const run = async (t: import("../db/pool.js").Tx) => {
    const acct = await account(t, "merchant_payable", merchantId);
    const owed = -(await balance(t, acct));
    const held = -(await balance(t, await account(t, "dispute_hold", merchantId)));
    const m = (await t.query("SELECT coalesce(verified_at, created_at) AS since FROM merchants WHERE id=$1", [merchantId])).rows[0];
    let pendingHold = 0;
    if (m && Date.now() - new Date(m.since).getTime() < d.cfg.NEW_MERCHANT_DAYS * 86400000) {
      const r = await t.query<{ s: number }>(
        `SELECT coalesce(sum(amount - fee),0)::bigint AS s FROM payments WHERE merchant_id=$1 AND status='succeeded'
         AND completed_at > now() - make_interval(hours => $2)`, [merchantId, d.cfg.NEW_MERCHANT_HOLD_HOURS]);
      pendingHold = r.rows[0]!.s;
    }
    return { owed, held, inHoldWindow: pendingHold, available: Math.max(0, owed - pendingHold) };
  };
  return tx ? run(tx) : withTx(d.db, run);
}

export async function requestPayout(d: Deps, ownerId: string, amount: number, idempotencyKey: string) {
  const m = (await d.db.query("SELECT * FROM merchants WHERE owner_user_id=$1 AND status='active' LIMIT 1", [ownerId])).rows[0];
  if (!m) throw notFound("Active merchant");
  if (!Number.isSafeInteger(amount) || amount < d.cfg.MIN_PAYMENT_UGX) throw unprocessable("AMOUNT_OUT_OF_RANGE", `Minimum payout is ${d.cfg.MIN_PAYMENT_UGX} UGX`);
  const payoutId = await withTx(d.db, async (tx) => {
    const prior = await tx.query("SELECT id FROM payouts WHERE merchant_id=$1 AND idempotency_key=$2", [m.id, idempotencyKey]);
    if (prior.rows[0]) return prior.rows[0].id as string;
    await tx.query("SELECT id FROM merchants WHERE id=$1 FOR UPDATE", [m.id]); // serialise payouts per merchant
    const b = await availableBalance(d, m.id, tx);
    if (amount > b.available) throw unprocessable("INSUFFICIENT_FUNDS", `Available to pay out: ${b.available} UGX`);
    const r = await tx.query<{ id: string }>(
      "INSERT INTO payouts (merchant_id, amount, phone, provider, idempotency_key) VALUES ($1,$2,$3,$4,$5) RETURNING id",
      [m.id, amount, m.payout_phone, d.provider.name, idempotencyKey]);
    const id = r.rows[0]!.id;
    await postPayoutReserve(tx, id, m.id, amount);
    await audit(tx, ownerId, "payout.request", id, { amount });
    return id;
  });
  await d.jobs.enqueue("payout.submit", { payoutId }, { jobId: `payout-${payoutId}` });
  return (await d.db.query("SELECT id, amount, status, created_at FROM payouts WHERE id=$1", [payoutId])).rows[0];
}

export async function submitPayout(d: Deps, payoutId: string) {
  const p = (await d.db.query("SELECT * FROM payouts WHERE id=$1", [payoutId])).rows[0];
  if (!p || p.status !== "requested") return;
  try {
    const t = await d.provider.disburse({ reference: p.id, amount: p.amount, currency: "UGX", phone: p.phone, description: "SMQR settlement", callbackUrl: `${d.cfg.PUBLIC_BASE_URL}/v1/webhooks/${d.provider.name}` });
    await d.db.query("UPDATE payouts SET status='pending', provider_txn_id=$2, updated_at=now() WHERE id=$1 AND status='requested'", [p.id, t.providerTxnId]);
  } catch (e) {
    if (e instanceof ProviderError && !e.retryable) {
      await failPayout(d, p.id, e.providerCode ?? "PROVIDER_REJECTED");
      return;
    }
    throw e; // job retries with backoff
  }
}

async function failPayout(d: Deps, payoutId: string, reason: string) {
  await withTx(d.db, async (tx) => {
    const p = (await tx.query("SELECT * FROM payouts WHERE id=$1 FOR UPDATE", [payoutId])).rows[0];
    if (!p || p.status === "failed" || p.status === "succeeded") return;
    await tx.query("UPDATE payouts SET status='failed', failure_reason=$2, updated_at=now() WHERE id=$1", [p.id, reason]);
    await postPayoutReversed(tx, p.id, p.merchant_id, p.amount);
  });
}

export async function settlePayout(d: Deps, payoutId: string, providerTxnId: string) {
  const t = await d.provider.getDisbursement(providerTxnId);
  if (t.status === "pending") return "pending";
  if (t.status === "failed") { await failPayout(d, payoutId, "PROVIDER_FAILED"); return "failed"; }
  return withTx(d.db, async (tx) => {
    const p = (await tx.query("SELECT * FROM payouts WHERE id=$1 FOR UPDATE", [payoutId])).rows[0];
    if (!p || (p.status !== "pending" && p.status !== "requested")) return "ignored";
    await tx.query("UPDATE payouts SET status='succeeded', provider_txn_id=$2, updated_at=now() WHERE id=$1", [p.id, providerTxnId]);
    await postPayoutSettled(tx, p.id, p.amount);
    return "succeeded";
  });
}
