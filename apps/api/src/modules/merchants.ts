/** Merchant onboarding, tills and KYC verification (check 1: names from KYC, photos from field agents). */
import { geohashEncode } from "@smqr/core";
import type { Deps } from "../deps.js";
import { withTx } from "../db/pool.js";
import { conflict, notFound } from "../lib/errors.js";
import { audit } from "./payments.js";

export async function applyAsMerchant(d: Deps, userId: string, inp: { tradingName: string; payoutPhone: string; alertPhone?: string; kind: "fixed" | "mobile"; registrationNo?: string; hasSmartphone: boolean }) {
  const existing = await d.db.query("SELECT id FROM merchants WHERE owner_user_id=$1", [userId]);
  if (existing.rows[0]) throw conflict("ALREADY_MERCHANT", "You already have a merchant account");
  return withTx(d.db, async (tx) => {
    const r = await tx.query(
      `INSERT INTO merchants (owner_user_id, trading_name, payout_phone, alert_phone, kind, registration_no, tier)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id, code, status`,
      [userId, inp.tradingName, inp.payoutPhone, inp.alertPhone ?? inp.payoutPhone, inp.kind, inp.registrationNo ?? null, inp.hasSmartphone ? "standard" : "static_only"]);
    await tx.query("UPDATE users SET role='merchant' WHERE id=$1 AND role='customer'", [userId]);
    await audit(tx, userId, "merchant.apply", r.rows[0].id, { tradingName: inp.tradingName });
    return r.rows[0];
  });
}

/** Done by a KYC reviewer after a field visit: legal name from URSB/NIN, agent photo, GPS of the till. */
export async function verifyMerchant(d: Deps, adminId: string, merchantId: string, inp: { legalName: string; photoUrl: string; till: { label: string; city: string; area?: string; lat: number; lon: number; mcc?: string } }) {
  return withTx(d.db, async (tx) => {
    const m = (await tx.query("SELECT * FROM merchants WHERE id=$1 FOR UPDATE", [merchantId])).rows[0];
    if (!m) throw notFound("Merchant");
    await tx.query("UPDATE merchants SET legal_name=$2, photo_url=$3, status='active', verified_at=now(), verified_by=$4 WHERE id=$1",
      [merchantId, inp.legalName, inp.photoUrl, adminId]);
    const t = await tx.query(
      `INSERT INTO tills (merchant_id, label, city, area, mcc, geohash) VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (merchant_id, label) DO UPDATE SET city=EXCLUDED.city, area=EXCLUDED.area, geohash=EXCLUDED.geohash RETURNING id`,
      [merchantId, inp.till.label, inp.till.city, inp.till.area ?? null, inp.till.mcc ?? "5411", geohashEncode(inp.till.lat, inp.till.lon, 7)]);
    await audit(tx, adminId, "merchant.verify", merchantId, { legalName: inp.legalName });
    return { merchantId, tillId: t.rows[0].id };
  });
}

export async function setMerchantStatus(d: Deps, adminId: string, merchantId: string, status: "active" | "suspended") {
  const r = await d.db.query("UPDATE merchants SET status=$2 WHERE id=$1 RETURNING id", [merchantId, status]);
  if (!r.rows[0]) throw notFound("Merchant");
  if (status === "suspended") await d.db.query("UPDATE payment_codes SET state='revoked', revoked_at=now(), revoked_by=$2 WHERE merchant_id=$1 AND state='issued'", [merchantId, adminId]);
  await audit(d.db, adminId, `merchant.${status}`, merchantId, {});
}

export async function myMerchant(d: Deps, userId: string) {
  const m = (await d.db.query("SELECT id, code, trading_name, legal_name, status, tier, kind, photo_url, payout_phone, alert_phone, verified_at FROM merchants WHERE owner_user_id=$1", [userId])).rows[0];
  if (!m) throw notFound("Merchant");
  const tills = (await d.db.query("SELECT id, label, city, area, geohash, active FROM tills WHERE merchant_id=$1 ORDER BY label", [m.id])).rows;
  return { ...m, tills };
}

export async function merchantPayments(d: Deps, userId: string, limit: number, f: { status?: string; before?: string } = {}) {
  const r = await d.db.query(
    `SELECT p.id, p.amount, p.fee, p.status, p.created_at, p.completed_at, pc.reference, pc.kind AS code_kind, pc.name AS code_name, t.label AS till, p.payer_phone
     FROM payments p JOIN merchants m ON m.id=p.merchant_id JOIN payment_codes pc ON pc.id=p.code_id JOIN tills t ON t.id=p.till_id
     WHERE m.owner_user_id=$1 AND ($3::text IS NULL OR p.status = $3) AND ($4::timestamptz IS NULL OR p.created_at < $4)
     ORDER BY p.created_at DESC LIMIT $2`, [userId, limit, f.status ?? null, f.before ?? null]);
  return r.rows.map((x) => ({ ...x, payer_phone: x.payer_phone.slice(0, 4) + "xxxxx" + x.payer_phone.slice(-3) }));
}
