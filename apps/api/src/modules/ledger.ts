/**
 * Double-entry ledger. Positive posting = debit, negative = credit. A deferred trigger rejects any
 * journal entry that does not sum to zero, and postings are append-only.
 *
 * Accounts:
 *   provider_clearing   asset: money held at the provider (MarzPay wallet)
 *   merchant_payable    liability per merchant: what we owe the merchant
 *   platform_fees       revenue
 *   payout_clearing     liability: payouts sent, not yet confirmed
 *   dispute_hold        liability per merchant: funds frozen by a fraud report
 */
import type { Tx } from "../db/pool.js";

type Kind = "provider_clearing" | "merchant_payable" | "platform_fees" | "payout_clearing" | "dispute_hold";

export async function account(tx: Tx, kind: Kind, merchantId: string | null = null): Promise<string> {
  await tx.query("INSERT INTO ledger_accounts (kind, merchant_id) VALUES ($1,$2) ON CONFLICT DO NOTHING", [kind, merchantId]);
  const r = await tx.query<{ id: string }>("SELECT id FROM ledger_accounts WHERE kind = $1 AND merchant_id IS NOT DISTINCT FROM $2", [kind, merchantId]);
  return r.rows[0]!.id;
}

export async function post(tx: Tx, memo: string, refs: { paymentId?: string; payoutId?: string }, lines: [string, number][]): Promise<string> {
  const lines2 = lines.filter(([, a]) => a !== 0);
  const sum = lines2.reduce((s, [, a]) => s + a, 0);
  if (sum !== 0) throw new Error("unbalanced journal entry");
  for (const [, a] of lines2) if (!Number.isSafeInteger(a)) throw new Error("non-integer amount");
  const e = await tx.query<{ id: string }>("INSERT INTO journal_entries (payment_id, payout_id, memo) VALUES ($1,$2,$3) RETURNING id", [refs.paymentId ?? null, refs.payoutId ?? null, memo]);
  const id = e.rows[0]!.id;
  for (const [acct, amount] of lines2) await tx.query("INSERT INTO postings (entry_id, account_id, amount) VALUES ($1,$2,$3)", [id, acct, amount]);
  return id;
}

export async function balance(tx: Tx, accountId: string): Promise<number> {
  const r = await tx.query<{ b: number }>("SELECT coalesce(sum(amount),0)::bigint AS b FROM postings WHERE account_id = $1", [accountId]);
  return r.rows[0]!.b;
}

/** Collection confirmed: provider owes us amount; we owe merchant amount - fee; fee is revenue. */
export async function postCollection(tx: Tx, p: { id: string; merchantId: string; amount: number; fee: number }) {
  await post(tx, "collection", { paymentId: p.id }, [
    [await account(tx, "provider_clearing"), p.amount],
    [await account(tx, "merchant_payable", p.merchantId), -(p.amount - p.fee)],
    [await account(tx, "platform_fees"), -p.fee],
  ]);
}

/** Fraud report on a settled payment: move the merchant's share into a hold. */
export async function postHold(tx: Tx, p: { id: string; merchantId: string; amount: number; fee: number }) {
  const net = p.amount - p.fee;
  await post(tx, "dispute hold", { paymentId: p.id }, [
    [await account(tx, "merchant_payable", p.merchantId), net],
    [await account(tx, "dispute_hold", p.merchantId), -net],
  ]);
}

export async function postPayoutReserve(tx: Tx, payoutId: string, merchantId: string, amount: number) {
  await post(tx, "payout reserve", { payoutId }, [
    [await account(tx, "merchant_payable", merchantId), amount],
    [await account(tx, "payout_clearing"), -amount],
  ]);
}
export async function postPayoutSettled(tx: Tx, payoutId: string, amount: number) {
  await post(tx, "payout settled", { payoutId }, [
    [await account(tx, "payout_clearing"), amount],
    [await account(tx, "provider_clearing"), -amount],
  ]);
}
export async function postPayoutReversed(tx: Tx, payoutId: string, merchantId: string, amount: number) {
  await post(tx, "payout failed", { payoutId }, [
    [await account(tx, "payout_clearing"), amount],
    [await account(tx, "merchant_payable", merchantId), -amount],
  ]);
}
