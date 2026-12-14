/**
 * Payment lifecycle.
 *   initiated -> pending -> succeeded | failed ; succeeded -> held (fraud report)
 * The dynamic nonce is consumed with one atomic UPDATE ... WHERE state='issued' (spec V16), so two phones
 * scanning the same code at once get exactly one payment (T6). The ledger posts only after the provider
 * confirms by signed webhook and a follow-up status read.
 */
import type { Deps } from "../deps.js";
import { withTx, type Tx } from "../db/pool.js";
import { AppError, conflict, forbidden, notFound, unprocessable } from "../lib/errors.js";
import { formatUgx, maskPhone } from "../lib/notify.js";
import { ProviderError } from "../providers/types.js";
import { CodeRejected, resolvePayload, resolveUssdOtp, type ResolvedCode } from "./codes.js";
import { postCollection, postHold } from "./ledger.js";

export interface InitiateInput {
  payerUserId: string;
  payerPhone: string;
  idempotencyKey: string;
  source: { payload: string } | { merchantCode: string; otp: string };
  amount?: number;
  confirmedShop: boolean;
  locationCheck: "match" | "mismatch" | "unchecked";
  payerArea5?: string;
}

export interface PaymentView {
  id: string; status: string; amount: number; currency: string; merchantName: string; merchantCode: string;
  reference: string | null; createdAt: string; completedAt: string | null; failureReason: string | null; canReportWrongShopUntil: string | null;
}

const VIEW_SQL = `SELECT p.*, m.trading_name, m.code AS merchant_code, pc.reference FROM payments p
  JOIN merchants m ON m.id = p.merchant_id JOIN payment_codes pc ON pc.id = p.code_id`;

function view(d: Deps, r: any): PaymentView {
  const until = r.completed_at ? new Date(new Date(r.completed_at).getTime() + d.cfg.WRONG_SHOP_WINDOW_MINUTES * 60000) : null;
  return {
    id: r.id, status: r.status, amount: r.amount, currency: r.currency, merchantName: r.trading_name, merchantCode: r.merchant_code,
    reference: r.reference, createdAt: new Date(r.created_at).toISOString(), completedAt: r.completed_at ? new Date(r.completed_at).toISOString() : null,
    failureReason: r.failure_reason, canReportWrongShopUntil: r.status === "succeeded" && until ? until.toISOString() : null,
  };
}

export async function getPayment(d: Deps, id: string, userId?: string): Promise<PaymentView> {
  const r = await d.db.query(`${VIEW_SQL} WHERE p.id = $1`, [id]);
  const row = r.rows[0];
  if (!row || (userId && row.payer_user_id !== userId)) throw notFound("Payment");
  return view(d, row);
}

export async function initiatePayment(d: Deps, inp: InitiateInput): Promise<PaymentView> {
  if (!inp.confirmedShop) throw unprocessable("SHOP_NOT_CONFIRMED", "Confirm that this is the shop in front of you");

  const existing = await d.db.query(`${VIEW_SQL} WHERE p.payer_phone = $1 AND p.idempotency_key = $2`, [inp.payerPhone, inp.idempotencyKey]);
  if (existing.rows[0]) return view(d, existing.rows[0]); // T10: retry returns the same payment

  const code: ResolvedCode = "payload" in inp.source
    ? await resolvePayload(d, inp.source.payload)
    : await resolveUssdOtp(d, inp.source.merchantCode, inp.source.otp);

  let amount: number;
  if (code.kind === "static") {
    if (inp.amount === undefined) throw unprocessable("AMOUNT_REQUIRED", "Enter the amount");
    amount = inp.amount;
  } else {
    if (inp.amount !== undefined && inp.amount !== code.amount) throw new CodeRejected("REJECT_MISMATCH", "Amount differs from the amount on the code");
    amount = code.amount!;
  }
  if (!Number.isSafeInteger(amount) || amount < d.cfg.MIN_PAYMENT_UGX || amount > code.maxAmount) {
    throw unprocessable("AMOUNT_OUT_OF_RANGE", `Amount must be a whole number from ${d.cfg.MIN_PAYMENT_UGX} to ${code.maxAmount} UGX for this merchant`);
  }
  const fee = Math.floor((amount * d.cfg.FEE_BPS) / 10000);

  const created = await withTx(d.db, async (tx) => {
    let tillId: string, merchantId: string;
    if (code.kind === "static") {
      const r = await tx.query("SELECT till_id, merchant_id FROM payment_codes WHERE id=$1 AND state='issued' AND expires_at > to_timestamp($2)", [code.codeId, d.now()]);
      if (!r.rows[0]) throw new CodeRejected("REJECT_REVOKED", "This code is no longer valid");
      ({ till_id: tillId, merchant_id: merchantId } = r.rows[0]);
    } else {
      const r = await tx.query(
        `UPDATE payment_codes SET state='consumed', consumed_at=now()
         WHERE id=$1 AND state='issued' AND expires_at > to_timestamp($2) RETURNING till_id, merchant_id`, [code.codeId, d.now()]);
      if (!r.rows[0]) throw new CodeRejected("REJECT_REPLAY", "This code has already been used or has expired");
      ({ till_id: tillId, merchant_id: merchantId } = r.rows[0]);
    }
    const ins = await tx.query<{ id: string }>(
      `INSERT INTO payments (code_id, merchant_id, till_id, payer_user_id, payer_phone, amount, fee, provider, idempotency_key, location_check, confirmed_shop, payer_area5)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,true,$11)
       ON CONFLICT (payer_phone, idempotency_key) DO NOTHING RETURNING id`,
      [code.codeId, merchantId, tillId, inp.payerUserId, inp.payerPhone, amount, fee, d.provider.name, inp.idempotencyKey, inp.locationCheck, inp.payerArea5 ?? null]);
    if (!ins.rows[0]) throw conflict("IDEMPOTENCY_RACE", "A payment with this key is already in progress");
    await audit(tx, inp.payerUserId, "payment.initiate", ins.rows[0].id, { amount, kind: code.kind, location: inp.locationCheck });
    return ins.rows[0].id;
  });

  await submitCollection(d, created);
  return getPayment(d, created);
}

/** Calls the provider. Safe to repeat: the payment id is the provider idempotency key. */
export async function submitCollection(d: Deps, paymentId: string): Promise<void> {
  const p = (await d.db.query("SELECT p.*, m.trading_name FROM payments p JOIN merchants m ON m.id=p.merchant_id WHERE p.id=$1", [paymentId])).rows[0];
  if (!p || p.status !== "initiated") return;
  try {
    const t = await d.provider.collect({
      reference: p.id, amount: p.amount, currency: "UGX", phone: p.payer_phone,
      description: `Pay ${p.trading_name}`.slice(0, 100), callbackUrl: `${d.cfg.PUBLIC_BASE_URL}/v1/webhooks/${d.provider.name}`,
    });
    await d.db.query("UPDATE payments SET status='pending', provider_txn_id=$2, updated_at=now() WHERE id=$1 AND status='initiated'", [p.id, t.providerTxnId]);
    await d.jobs.enqueue("payment.reconcile", { paymentId: p.id }, { delayMs: 30_000, jobId: `reconcile-${p.id}-1` });
  } catch (e) {
    if (e instanceof ProviderError && !e.retryable) {
      await d.db.query("UPDATE payments SET status='failed', failure_reason=$2, updated_at=now() WHERE id=$1 AND status='initiated'", [p.id, e.providerCode ?? "PROVIDER_REJECTED"]);
      d.log.warn({ paymentId: p.id, err: e.message }, "collection rejected");
      return;
    }
    d.log.error({ paymentId: p.id, err: (e as Error).message }, "collection submit failed, will retry");
    await d.jobs.enqueue("payment.reconcile", { paymentId: p.id }, { delayMs: 30_000, jobId: `reconcile-${p.id}-0` });
  }
}

/**
 * Applies a provider outcome for a collection. Called from the webhook job and the reconcile job.
 * Always re-reads status from the provider: a webhook alone never moves money.
 */
export async function settleCollection(d: Deps, paymentId: string, providerTxnId: string): Promise<"succeeded" | "failed" | "pending" | "ignored"> {
  const t = await d.provider.getCollection(providerTxnId);
  if (t.status === "pending") return "pending";
  if (t.status === "completed" && t.amount === undefined) {
    // Never credit an amount we could not read from the provider. Keep retrying and alert operators.
    d.log.error({ paymentId, providerTxnId }, "MarzPay status has no amount; payment left pending");
    return "pending";
  }
  const result = await withTx(d.db, async (tx) => {
    const r = await tx.query("SELECT * FROM payments WHERE id=$1 FOR UPDATE", [paymentId]);
    const p = r.rows[0];
    if (!p) return "ignored" as const;
    if (p.provider_txn_id && p.provider_txn_id !== providerTxnId) return "ignored" as const;
    // The transaction read back from MarzPay must belong to this payment. Guards unsigned webhooks that name
    // someone else's completed transaction.
    if (t.reference && t.reference !== p.id) return "ignored" as const;
    if (!p.provider_txn_id && !t.reference) return "ignored" as const;
    if (p.status !== "initiated" && p.status !== "pending") return "ignored" as const; // already final: duplicate delivery (T12)
    if (t.status === "failed") {
      await tx.query("UPDATE payments SET status='failed', failure_reason='PROVIDER_FAILED', provider_txn_id=$2, updated_at=now() WHERE id=$1", [p.id, providerTxnId]);
      return "failed" as const;
    }
    if (t.amount !== p.amount) {
      await tx.query("UPDATE payments SET status='failed', failure_reason='AMOUNT_MISMATCH', provider_txn_id=$2, updated_at=now() WHERE id=$1", [p.id, providerTxnId]);
      await audit(tx, null, "payment.amount_mismatch", p.id, { expected: p.amount, got: t.amount });
      return "failed" as const;
    }
    await tx.query("UPDATE payments SET status='succeeded', provider_txn_id=$2, completed_at=now(), updated_at=now() WHERE id=$1", [p.id, providerTxnId]);
    await postCollection(tx, { id: p.id, merchantId: p.merchant_id, amount: p.amount, fee: p.fee });
    const open = await tx.query("SELECT 1 FROM fraud_reports WHERE payment_id=$1 AND kind='wrong_shop' AND status='open'", [p.id]);
    if (open.rows[0]) {
      await tx.query("UPDATE payments SET status='held' WHERE id=$1", [p.id]);
      await postHold(tx, { id: p.id, merchantId: p.merchant_id, amount: p.amount, fee: p.fee });
    }
    return "succeeded" as const;
  });
  if (result === "succeeded") await alertMerchant(d, paymentId);
  return result;
}

/** Check 4: merchant hears about every payment at once, by SMS and push. */
async function alertMerchant(d: Deps, paymentId: string) {
  const r = await d.db.query(
    `SELECT p.amount, p.payer_phone, p.payer_user_id, u.display_name, m.alert_phone, m.owner_user_id, pc.reference, t.label
     FROM payments p JOIN merchants m ON m.id=p.merchant_id JOIN payment_codes pc ON pc.id=p.code_id JOIN tills t ON t.id=p.till_id
     LEFT JOIN users u ON u.id=p.payer_user_id WHERE p.id=$1`, [paymentId]);
  const a = r.rows[0];
  if (!a) return;
  const who = a.display_name ? `${a.display_name} (${maskPhone(a.payer_phone)})` : maskPhone(a.payer_phone);
  const text = `Received ${formatUgx(a.amount)} from ${who}, ref ${a.reference ?? "-"}, till ${a.label}. If you did not serve this customer, reply via the app.`;
  await d.jobs.enqueue("notify.sms", { to: a.alert_phone, text });
  await d.jobs.enqueue("notify.push", { userId: a.owner_user_id, title: `Received ${formatUgx(a.amount)}`, body: text, data: { paymentId } });
  if (a.payer_user_id) await d.jobs.enqueue("notify.push", { userId: a.payer_user_id, title: "Payment complete", body: `Show this to the cashier. ${formatUgx(a.amount)}, ref ${a.reference ?? "-"}.`, data: { paymentId } });
}

/** Check 5: customer says "wrong shop" within the window. Funds move to a hold for review. */
export async function reportWrongShop(d: Deps, userId: string, paymentId: string, details?: string) {
  return withTx(d.db, async (tx) => {
    const p = (await tx.query("SELECT * FROM payments WHERE id=$1 FOR UPDATE", [paymentId])).rows[0];
    if (!p || p.payer_user_id !== userId) throw notFound("Payment");
    const ref = p.completed_at ?? p.created_at;
    if (Date.now() - new Date(ref).getTime() > d.cfg.WRONG_SHOP_WINDOW_MINUTES * 60000) {
      throw new AppError(409, "WINDOW_CLOSED", "The report window has closed. Contact support.");
    }
    if (!["initiated", "pending", "succeeded"].includes(p.status)) throw conflict("NOT_REPORTABLE", "This payment cannot be reported");
    const rep = await tx.query<{ id: string }>(
      "INSERT INTO fraud_reports (kind, reporter_id, payment_id, merchant_id, details) VALUES ('wrong_shop',$1,$2,$3,$4) RETURNING id",
      [userId, p.id, p.merchant_id, details ?? null]);
    if (p.status === "succeeded") {
      await tx.query("UPDATE payments SET status='held', updated_at=now() WHERE id=$1", [p.id]);
      await postHold(tx, { id: p.id, merchantId: p.merchant_id, amount: p.amount, fee: p.fee });
    }
    await audit(tx, userId, "report.wrong_shop", p.id, {});
    return { reportId: rep.rows[0]!.id };
  });
}

/** Customer pressed "No, this is not the shop" on the confirm screen. No money moved; record evidence. */
export async function reportNotThisShop(d: Deps, userId: string, payload: string, details?: string) {
  let merchantId: string | null = null;
  try {
    const c = await resolvePayload(d, payload);
    merchantId = (await d.db.query("SELECT id FROM merchants WHERE code=$1", [c.merchant.code])).rows[0]?.id ?? null;
  } catch { /* invalid code: still record */ }
  const r = await d.db.query<{ id: string }>(
    "INSERT INTO fraud_reports (kind, reporter_id, merchant_id, details) VALUES ('not_this_shop',$1,$2,$3) RETURNING id", [userId, merchantId, details ?? null]);
  return { reportId: r.rows[0]!.id };
}

/**
 * Merchant: "Customer paid but I got nothing". Flags payments in the last hour, to any other merchant,
 * made by phones in the same ~5 km cell as this till. Those merchants get reviewed (sticker swap signal).
 */
export async function reportPaidGotNothing(d: Deps, ownerId: string, tillId: string, details?: string) {
  const till = (await d.db.query("SELECT t.*, m.id AS mid FROM tills t JOIN merchants m ON m.id=t.merchant_id WHERE t.id=$1 AND m.owner_user_id=$2", [tillId, ownerId])).rows[0];
  if (!till) throw forbidden();
  const suspects = await d.db.query<{ merchant_id: string; n: number }>(
    `SELECT merchant_id, count(*)::int AS n FROM payments
     WHERE created_at > now() - interval '1 hour' AND merchant_id <> $1 AND payer_area5 = $2
     GROUP BY merchant_id ORDER BY n DESC LIMIT 20`, [till.mid, String(till.geohash).slice(0, 5)]);
  for (const s of suspects.rows) {
    await d.db.query("INSERT INTO fraud_reports (kind, reporter_id, merchant_id, victim_merchant_id, details) VALUES ('paid_got_nothing',$1,$2,$3,$4)",
      [ownerId, s.merchant_id, till.mid, details ?? null]);
  }
  if (!suspects.rows.length) {
    await d.db.query("INSERT INTO fraud_reports (kind, reporter_id, victim_merchant_id, details) VALUES ('paid_got_nothing',$1,$2,$3)", [ownerId, till.mid, details ?? null]);
  }
  return { flaggedMerchants: suspects.rows.length };
}

export async function audit(tx: Tx | Deps["db"], actor: string | null, action: string, subject: string | null, detail: unknown) {
  await tx.query("INSERT INTO audit_log (actor_id, action, subject, detail) VALUES ($1,$2,$3,$4)", [actor, action, subject, JSON.stringify(detail)]);
}
