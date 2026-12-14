/**
 * Read models for the admin portal and the merchant payments screen. Lists use keyset paging on created_at
 * (pass the last row's createdAt as `before`) so pages stay stable while new payments arrive.
 */
import type { Deps } from "../deps.js";
import { notFound } from "../lib/errors.js";
import { availableBalance } from "./payouts.js";

const TZ = "Africa/Kampala";
const SETTLED = "('succeeded','held')";

export type PaymentStatus = "initiated" | "pending" | "succeeded" | "failed" | "held" | "reversed";

export interface PaymentFilter {
  status?: PaymentStatus;
  merchantId?: string;
  ownerId?: string;
  payerUserId?: string;
  q?: string;
  from?: string;
  to?: string;
  before?: string;
  limit: number;
}

export interface AdminPayment {
  id: string; amount: number; fee: number; status: PaymentStatus; createdAt: string; completedAt: string | null;
  reference: string | null; provider: string; locationCheck: string; failureReason: string | null;
  payer: { userId: string | null; phone: string; name: string | null };
  merchant: { id: string; code: string; name: string };
  till: { label: string };
  code: { id: string; kind: string; name: string | null };
}

function paymentWhere(f: PaymentFilter) {
  const where: string[] = [];
  const args: unknown[] = [];
  const add = (sql: string, v: unknown) => { args.push(v); where.push(sql.replaceAll("?", `$${args.length}`)); };
  if (f.status) add("p.status = ?", f.status);
  if (f.merchantId) add("p.merchant_id = ?", f.merchantId);
  if (f.ownerId) add("m.owner_user_id = ?", f.ownerId);
  if (f.payerUserId) add("p.payer_user_id = ?", f.payerUserId);
  if (f.from) add("p.created_at >= ?", f.from);
  if (f.to) add("p.created_at < ?", f.to);
  if (f.before) add("p.created_at < ?", f.before);
  if (f.q) {
    const q = f.q.trim();
    const digits = q.replace(/\D/g, "");
    // Phone search matches the last digits, so 0772123456, 772123456 and +256772123456 all find the same payer.
    if (digits.length >= 6 && /^[+\d\s]+$/.test(q)) add("p.payer_phone LIKE ?", `%${digits.slice(-9)}`);
    else add("(m.code ILIKE ? OR m.trading_name ILIKE ? OR pc.reference ILIKE ? OR p.id::text LIKE ?)", `%${q.replace(/[%_\\]/g, "")}%`);
  }
  return { where: where.length ? `WHERE ${where.join(" AND ")}` : "", args };
}

const PAYMENT_SELECT = `SELECT p.id, p.amount, p.fee, p.status, p.created_at, p.completed_at, p.provider, p.location_check, p.failure_reason,
    p.payer_user_id, p.payer_phone, u.display_name AS payer_name, m.id AS merchant_id, m.code AS merchant_code, m.trading_name,
    t.label AS till_label, pc.id AS code_id, pc.kind AS code_kind, pc.name AS code_name, pc.reference
  FROM payments p JOIN merchants m ON m.id = p.merchant_id JOIN tills t ON t.id = p.till_id
  JOIN payment_codes pc ON pc.id = p.code_id LEFT JOIN users u ON u.id = p.payer_user_id`;

function toPayment(x: any): AdminPayment {
  return {
    id: x.id, amount: Number(x.amount), fee: Number(x.fee), status: x.status,
    createdAt: new Date(x.created_at).toISOString(), completedAt: x.completed_at ? new Date(x.completed_at).toISOString() : null,
    reference: x.reference, provider: x.provider, locationCheck: x.location_check, failureReason: x.failure_reason,
    payer: { userId: x.payer_user_id, phone: x.payer_phone, name: x.payer_name },
    merchant: { id: x.merchant_id, code: x.merchant_code, name: x.trading_name },
    till: { label: x.till_label },
    code: { id: x.code_id, kind: x.code_kind, name: x.code_name },
  };
}

export async function listPayments(d: Deps, f: PaymentFilter): Promise<AdminPayment[]> {
  const { where, args } = paymentWhere(f);
  const r = await d.db.query(`${PAYMENT_SELECT} ${where} ORDER BY p.created_at DESC LIMIT $${args.length + 1}`, [...args, f.limit]);
  return r.rows.map(toPayment);
}

/** Count and settled total for the same filter, so a list can show what it adds up to. */
export async function paymentTotals(d: Deps, f: Omit<PaymentFilter, "before" | "limit">) {
  const { where, args } = paymentWhere({ ...f, limit: 0 });
  const r = await d.db.query(
    `SELECT count(*)::int AS count, coalesce(sum(p.amount) FILTER (WHERE p.status IN ${SETTLED}),0)::bigint AS settled
     FROM payments p JOIN merchants m ON m.id = p.merchant_id JOIN payment_codes pc ON pc.id = p.code_id ${where}`, args);
  return { count: r.rows[0].count as number, settled: Number(r.rows[0].settled) };
}

export async function paymentDetail(d: Deps, id: string) {
  const r = await d.db.query(`${PAYMENT_SELECT} WHERE p.id = $1`, [id]);
  if (!r.rows[0]) throw notFound("Payment");
  const reports = await d.db.query("SELECT id, kind, status, details, created_at FROM fraud_reports WHERE payment_id = $1 ORDER BY created_at DESC", [id]);
  return {
    ...toPayment(r.rows[0]),
    reports: reports.rows.map((x) => ({ id: x.id, kind: x.kind, status: x.status, details: x.details, createdAt: new Date(x.created_at).toISOString() })),
  };
}

/** Settled money by day (Kampala time) for the last `days` days, oldest first, with empty days filled in. */
async function dailySeries(d: Deps, days: number, extra = "", args: unknown[] = []) {
  const r = await d.db.query(
    `WITH days AS (SELECT generate_series((now() AT TIME ZONE '${TZ}')::date - ($1::int - 1), (now() AT TIME ZONE '${TZ}')::date, '1 day')::date AS day)
     SELECT to_char(days.day, 'YYYY-MM-DD') AS day, count(p.id)::int AS count, coalesce(sum(p.amount),0)::bigint AS total
     FROM days LEFT JOIN payments p ON (p.created_at AT TIME ZONE '${TZ}')::date = days.day AND p.status IN ${SETTLED} ${extra}
     GROUP BY days.day ORDER BY days.day`, [days, ...args]);
  return r.rows.map((x) => ({ day: x.day as string, count: x.count as number, total: Number(x.total) }));
}

export async function overview(d: Deps) {
  const [today, week, counts, series, recent] = await Promise.all([
    d.db.query(`SELECT count(*)::int AS count, coalesce(sum(amount),0)::bigint AS total FROM payments
      WHERE status IN ${SETTLED} AND (created_at AT TIME ZONE '${TZ}')::date = (now() AT TIME ZONE '${TZ}')::date`),
    d.db.query(`SELECT count(*)::int AS count, coalesce(sum(amount),0)::bigint AS total FROM payments
      WHERE status IN ${SETTLED} AND created_at > now() - interval '7 days'`),
    d.db.query(`SELECT
        (SELECT count(*)::int FROM merchants WHERE status='pending') AS pending_merchants,
        (SELECT count(*)::int FROM merchants WHERE status='active') AS active_merchants,
        (SELECT count(*)::int FROM fraud_reports WHERE status='open') AS open_reports,
        (SELECT count(*)::int FROM payment_codes WHERE kind='static' AND state='issued' AND expires_at > now()) AS live_stickers,
        (SELECT count(DISTINCT payer_user_id)::int FROM payments WHERE created_at > now() - interval '30 days') AS active_customers,
        (SELECT count(*)::int FROM payments WHERE status IN ('initiated','pending')) AS in_flight`),
    dailySeries(d, 14),
    listPayments(d, { limit: 8 }),
  ]);
  const c = counts.rows[0];
  return {
    today: { count: today.rows[0].count as number, total: Number(today.rows[0].total) },
    week: { count: week.rows[0].count as number, total: Number(week.rows[0].total) },
    pendingMerchants: c.pending_merchants as number, activeMerchants: c.active_merchants as number,
    openReports: c.open_reports as number, liveStickers: c.live_stickers as number,
    activeCustomers: c.active_customers as number, inFlight: c.in_flight as number,
    series, recent,
  };
}

export async function listMerchants(d: Deps, f: { status?: "pending" | "active" | "suspended"; q?: string; limit: number }) {
  const where: string[] = [];
  const args: unknown[] = [];
  if (f.status) { args.push(f.status); where.push(`m.status = $${args.length}`); }
  if (f.q) { args.push(`%${f.q.trim().replace(/[%_\\]/g, "")}%`); where.push(`(m.code ILIKE $${args.length} OR m.trading_name ILIKE $${args.length} OR m.legal_name ILIKE $${args.length})`); }
  args.push(f.limit);
  const r = await d.db.query(
    `SELECT m.id, m.code, m.trading_name, m.legal_name, m.status, m.tier, m.kind, m.registration_no, m.created_at, m.verified_at,
       (SELECT count(*)::int FROM tills t WHERE t.merchant_id = m.id) AS tills,
       (SELECT count(*)::int FROM payments p WHERE p.merchant_id = m.id AND p.status IN ${SETTLED}) AS paid_count,
       (SELECT coalesce(sum(p.amount),0)::bigint FROM payments p WHERE p.merchant_id = m.id AND p.status IN ${SETTLED}) AS paid_total,
       EXISTS (SELECT 1 FROM payment_codes pc WHERE pc.merchant_id = m.id AND pc.kind='static' AND pc.state='issued' AND pc.expires_at > now()) AS has_sticker
     FROM merchants m ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY m.created_at DESC LIMIT $${args.length}`, args);
  return r.rows.map((x) => ({
    id: x.id, code: x.code, name: x.trading_name, legalName: x.legal_name, status: x.status, tier: x.tier, kind: x.kind,
    registrationNo: x.registration_no, createdAt: new Date(x.created_at).toISOString(), verifiedAt: x.verified_at ? new Date(x.verified_at).toISOString() : null,
    tills: x.tills as number, received: { count: x.paid_count as number, total: Number(x.paid_total) }, hasSticker: x.has_sticker as boolean,
  }));
}

export async function merchantDetail(d: Deps, id: string) {
  const r = await d.db.query(
    `SELECT m.*, u.phone AS owner_phone, u.display_name AS owner_name FROM merchants m JOIN users u ON u.id = m.owner_user_id WHERE m.id = $1`, [id]);
  const m = r.rows[0];
  if (!m) throw notFound("Merchant");
  const [tills, totals, series, balance] = await Promise.all([
    d.db.query("SELECT id, label, city, area, mcc, geohash, active FROM tills WHERE merchant_id = $1 ORDER BY label", [id]),
    paymentTotals(d, { merchantId: id }),
    dailySeries(d, 14, "AND p.merchant_id = $2", [id]),
    availableBalance(d, id),
  ]);
  return {
    id: m.id, code: m.code, name: m.trading_name, legalName: m.legal_name, status: m.status, tier: m.tier, kind: m.kind,
    registrationNo: m.registration_no, photoUrl: m.photo_url, payoutPhone: m.payout_phone, alertPhone: m.alert_phone,
    owner: { phone: m.owner_phone, name: m.owner_name },
    createdAt: new Date(m.created_at).toISOString(), verifiedAt: m.verified_at ? new Date(m.verified_at).toISOString() : null,
    tills: tills.rows, totals, series, balance,
  };
}

export async function listCustomers(d: Deps, f: { q?: string; limit: number }) {
  const args: unknown[] = [];
  let where = "";
  if (f.q) {
    const q = f.q.trim();
    const digits = q.replace(/\D/g, "");
    if (digits.length >= 6 && /^[+\d\s]+$/.test(q)) { args.push(`%${digits.slice(-9)}`); where = `WHERE u.phone LIKE $1`; }
    else { args.push(`%${q.replace(/[%_\\]/g, "")}%`); where = `WHERE u.display_name ILIKE $1`; }
  }
  args.push(f.limit);
  const r = await d.db.query(
    `SELECT u.id, u.phone, u.display_name, u.role, u.status, u.created_at,
       count(p.id)::int AS payments, coalesce(sum(p.amount) FILTER (WHERE p.status IN ${SETTLED}),0)::bigint AS paid, max(p.created_at) AS last_payment
     FROM users u JOIN payments p ON p.payer_user_id = u.id ${where}
     GROUP BY u.id ORDER BY max(p.created_at) DESC LIMIT $${args.length}`, args);
  return r.rows.map((x) => ({
    id: x.id, phone: x.phone, name: x.display_name, role: x.role, status: x.status, createdAt: new Date(x.created_at).toISOString(),
    payments: x.payments as number, paid: Number(x.paid), lastPaymentAt: x.last_payment ? new Date(x.last_payment).toISOString() : null,
  }));
}

export async function customerDetail(d: Deps, id: string) {
  const r = await d.db.query("SELECT id, phone, display_name, role, status, created_at FROM users WHERE id = $1", [id]);
  const u = r.rows[0];
  if (!u) throw notFound("Customer");
  const [totals, reports] = await Promise.all([
    paymentTotals(d, { payerUserId: id }),
    d.db.query("SELECT count(*)::int AS n FROM fraud_reports WHERE reporter_id = $1", [id]),
  ]);
  return { id: u.id, phone: u.phone, name: u.display_name, role: u.role, status: u.status, createdAt: new Date(u.created_at).toISOString(), totals, reportsFiled: reports.rows[0].n as number };
}

/** Today, last 7 days and last 30 days of settled money, for the merchant app. */
export async function merchantSummary(d: Deps, ownerId: string) {
  const r = await d.db.query(
    `SELECT
       count(*) FILTER (WHERE (p.created_at AT TIME ZONE '${TZ}')::date = (now() AT TIME ZONE '${TZ}')::date)::int AS today_count,
       coalesce(sum(p.amount) FILTER (WHERE (p.created_at AT TIME ZONE '${TZ}')::date = (now() AT TIME ZONE '${TZ}')::date),0)::bigint AS today_total,
       count(*) FILTER (WHERE p.created_at > now() - interval '7 days')::int AS week_count,
       coalesce(sum(p.amount) FILTER (WHERE p.created_at > now() - interval '7 days'),0)::bigint AS week_total,
       count(*) FILTER (WHERE p.created_at > now() - interval '30 days')::int AS month_count,
       coalesce(sum(p.amount) FILTER (WHERE p.created_at > now() - interval '30 days'),0)::bigint AS month_total
     FROM payments p JOIN merchants m ON m.id = p.merchant_id WHERE m.owner_user_id = $1 AND p.status IN ${SETTLED}`, [ownerId]);
  const x = r.rows[0];
  return {
    today: { count: x.today_count as number, total: Number(x.today_total) },
    week: { count: x.week_count as number, total: Number(x.week_total) },
    month: { count: x.month_count as number, total: Number(x.month_total) },
  };
}
