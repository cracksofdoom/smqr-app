/**
 * Issuing and resolving SMQR codes.
 * - Dynamic (per-sale) codes: amount + reference + 120 s expiry + single-use nonce (check 3).
 * - Static codes: printed stickers, lower trust tier, per-payment cap.
 * - USSD one-time codes (U1): 6 digits by SMS to a merchant without a smartphone, bound to amount, 5 min, single use.
 * Resolve returns the verified merchant profile from our registry, never from the code itself (check 1).
 */
import { buildE, randomNonce, verifyE, type DecodedCode, type VerifyResult } from "@smqr/core";
import type { Deps } from "../deps.js";
import { AppError, notFound, unprocessable } from "../lib/errors.js";
import { withTx } from "../db/pool.js";
import { otpHash, sixDigits } from "../security/otp.js";
import { DEFAULT_DESIGN, type StickerDesign } from "../lib/sticker.js";
import { audit } from "./payments.js";

/** Who is issuing or changing a code. Merchants act on their own tills; admins on any till. */
export type Actor = { userId: string; admin: boolean };

export interface TillRow {
  id: string; merchant_id: string; label: string; city: string; area: string | null; mcc: string; geohash: string; active: boolean;
}
export interface MerchantRow {
  id: string; code: string; owner_user_id: string; trading_name: string; legal_name: string | null; kind: "fixed" | "mobile";
  tier: "standard" | "static_only"; status: "pending" | "active" | "suspended"; photo_url: string | null;
  payout_phone: string; alert_phone: string; verified_at: Date | null; created_at: Date;
}

/** EMVCo tag 59 holds at most 25 characters; tag 60 at most 15. */
function emvName(s: string, n: number) { return s.normalize("NFC").replace(/[^\x20-\x7E]/g, "").slice(0, n).trim() || "Merchant"; }

async function loadTill(d: Deps, tillId: string, actor: Actor): Promise<{ till: TillRow; merchant: MerchantRow }> {
  const r = await d.db.query(
    `SELECT row_to_json(t) AS till, row_to_json(m) AS merchant FROM tills t JOIN merchants m ON m.id = t.merchant_id
     WHERE t.id = $1 AND ($3 OR m.owner_user_id = $2)`, [tillId, actor.userId, actor.admin]);
  const row = r.rows[0];
  if (!row) throw notFound("Till");
  const merchant = row.merchant as MerchantRow, till = row.till as TillRow;
  if (merchant.status !== "active") throw new AppError(409, "MERCHANT_NOT_ACTIVE", "This merchant is not verified yet or is suspended");
  if (!till.active) throw new AppError(409, "TILL_INACTIVE", "This till is switched off");
  return { till, merchant };
}

function checkAmount(d: Deps, amount: number) {
  if (!Number.isSafeInteger(amount) || amount < d.cfg.MIN_PAYMENT_UGX || amount > d.cfg.MAX_PAYMENT_UGX) {
    throw unprocessable("AMOUNT_OUT_OF_RANGE", `Amount must be a whole number from ${d.cfg.MIN_PAYMENT_UGX} to ${d.cfg.MAX_PAYMENT_UGX} UGX`);
  }
}

export async function issueDynamic(d: Deps, ownerId: string, tillId: string, amount: number, reference?: string) {
  checkAmount(d, amount);
  const { till, merchant } = await loadTill(d, tillId, { userId: ownerId, admin: false });
  const ref = reference ?? `S${Date.now().toString(36).toUpperCase()}`;
  if (!/^[A-Za-z0-9-]{1,25}$/.test(ref)) throw unprocessable("BAD_REFERENCE", "Reference: letters, digits and dashes, up to 25");
  const exp = d.now() + d.cfg.DYNAMIC_CODE_TTL_SECONDS;
  const nonce = randomNonce();
  const payload = await buildE({
    merchantId: merchant.code, name: emvName(merchant.trading_name, 25), city: emvName(till.city, 15), mcc: till.mcc,
    kid: d.signer.kid, exp, nonce, geohash: till.geohash, amount: String(amount), reference: ref, terminal: till.label, gui: d.cfg.SMQR_GUI,
  }, (m) => d.signer.sign(m));
  const r = await d.db.query<{ id: string }>(
    `INSERT INTO payment_codes (till_id, merchant_id, kind, nonce, kid, amount, reference, expires_at, payload, issued_by)
     VALUES ($1,$2,'dynamic',$3,$4,$5,$6,to_timestamp($7),$8,$9) RETURNING id`,
    [till.id, merchant.id, nonce, d.signer.kid, amount, ref, exp, payload, ownerId]);
  return { id: r.rows[0]!.id, payload, amount, reference: ref, expiresAt: exp };
}

/**
 * A printed sticker for a till. Only one static code per till is live: issuing a new one withdraws the old,
 * so a stolen or replaced sticker stops working. The design only changes how it prints.
 */
export async function issueStatic(d: Deps, actor: Actor, tillId: string, opts: { name?: string; design?: StickerDesign } = {}) {
  const { till, merchant } = await loadTill(d, tillId, actor);
  const exp = d.now() + d.cfg.STATIC_CODE_TTL_DAYS * 86400;
  const nonce = randomNonce();
  const payload = await buildE({
    merchantId: merchant.code, name: emvName(merchant.trading_name, 25), city: emvName(till.city, 15), mcc: till.mcc,
    kid: d.signer.kid, exp, nonce, geohash: till.geohash, terminal: till.label, gui: d.cfg.SMQR_GUI,
  }, (m) => d.signer.sign(m));
  const design = opts.design ?? DEFAULT_DESIGN;
  const name = opts.name ?? `Till ${till.label} sticker`;
  const r = await withTx(d.db, async (tx) => {
    await tx.query("UPDATE payment_codes SET state='revoked', revoked_at=now(), revoked_by=$2 WHERE till_id=$1 AND kind='static' AND state='issued'", [till.id, actor.userId]);
    const ins = await tx.query<{ id: string }>(
      `INSERT INTO payment_codes (till_id, merchant_id, kind, nonce, kid, expires_at, payload, name, design, issued_by)
       VALUES ($1,$2,'static',$3,$4,to_timestamp($5),$6,$7,$8,$9) RETURNING id`,
      [till.id, merchant.id, nonce, d.signer.kid, exp, payload, name, JSON.stringify(design), actor.userId]);
    await audit(tx, actor.userId, "code.issue_static", ins.rows[0]!.id, { tillId: till.id, merchantId: merchant.id, viaAdmin: actor.admin });
    return ins.rows[0]!;
  });
  return { id: r.id, payload, expiresAt: exp, name, design };
}

export interface CodeListItem {
  id: string; kind: "static" | "dynamic" | "ussd_otp"; state: "issued" | "consumed" | "revoked" | "expired";
  name: string | null; design: StickerDesign | null; amount: number | null; reference: string | null;
  payload: string | null; createdAt: string; expiresAt: string; revokedAt: string | null;
  till: { id: string; label: string }; merchant: { id: string; code: string; name: string };
  payments: { count: number; total: number };
}

/**
 * Codes for the management screens. Payloads are returned only for codes that can still be printed or shown
 * (static and issued); USSD one-time codes never carry a payload.
 */
export async function listCodes(d: Deps, f: { ownerId?: string; merchantId?: string; tillId?: string; kind?: "static" | "dynamic"; state?: "issued" | "revoked" | "consumed" | "expired"; before?: string; limit: number }): Promise<CodeListItem[]> {
  const where: string[] = ["pc.kind <> 'ussd_otp'"];
  const args: unknown[] = [];
  const add = (sql: string, v: unknown) => { args.push(v); where.push(sql.replace("?", `$${args.length}`)); };
  if (f.ownerId) add("m.owner_user_id = ?", f.ownerId);
  if (f.merchantId) add("pc.merchant_id = ?", f.merchantId);
  if (f.tillId) add("pc.till_id = ?", f.tillId);
  if (f.kind) add("pc.kind = ?", f.kind);
  if (f.state === "expired") where.push("pc.state = 'issued' AND pc.expires_at <= now()");
  else if (f.state === "issued") where.push("pc.state = 'issued' AND pc.expires_at > now()");
  else if (f.state) add("pc.state = ?", f.state);
  if (f.before) add("pc.created_at < ?", f.before);
  args.push(f.limit);
  const r = await d.db.query(
    `SELECT pc.id, pc.kind, pc.state, pc.name, pc.design, pc.amount, pc.reference, pc.payload, pc.created_at, pc.expires_at, pc.revoked_at,
            t.id AS till_id, t.label AS till_label, m.id AS merchant_id, m.code AS merchant_code, m.trading_name,
            (SELECT count(*)::int FROM payments p WHERE p.code_id = pc.id AND p.status IN ('succeeded','held')) AS paid_count,
            (SELECT coalesce(sum(p.amount),0)::bigint FROM payments p WHERE p.code_id = pc.id AND p.status IN ('succeeded','held')) AS paid_total
     FROM payment_codes pc JOIN tills t ON t.id = pc.till_id JOIN merchants m ON m.id = pc.merchant_id
     WHERE ${where.join(" AND ")} ORDER BY pc.created_at DESC LIMIT $${args.length}`, args);
  return r.rows.map((x) => {
    const expired = x.state === "issued" && new Date(x.expires_at).getTime() <= d.now() * 1000;
    const state = expired ? "expired" : x.state;
    return {
      id: x.id, kind: x.kind, state, name: x.name, design: x.design, amount: x.amount === null ? null : Number(x.amount), reference: x.reference,
      payload: x.kind === "static" && state === "issued" ? x.payload : null,
      createdAt: new Date(x.created_at).toISOString(), expiresAt: new Date(x.expires_at).toISOString(),
      revokedAt: x.revoked_at ? new Date(x.revoked_at).toISOString() : null,
      till: { id: x.till_id, label: x.till_label }, merchant: { id: x.merchant_id, code: x.merchant_code, name: x.trading_name },
      payments: { count: x.paid_count, total: Number(x.paid_total) },
    };
  });
}

async function ownedCode(d: Deps, actor: Actor, codeId: string) {
  const r = await d.db.query<{ id: string; kind: string; state: string; merchant_id: string }>(
    `SELECT pc.id, pc.kind, pc.state, pc.merchant_id FROM payment_codes pc JOIN merchants m ON m.id = pc.merchant_id
     WHERE pc.id = $1 AND pc.kind <> 'ussd_otp' AND ($3 OR m.owner_user_id = $2)`, [codeId, actor.userId, actor.admin]);
  const row = r.rows[0];
  if (!row) throw notFound("Code");
  return row;
}

/** Withdraws a code. Anyone who scans it afterwards is told it was withdrawn (REJECT_REVOKED). */
export async function revokeCode(d: Deps, actor: Actor, codeId: string) {
  const c = await ownedCode(d, actor, codeId);
  if (c.state !== "issued") throw new AppError(409, "NOT_LIVE", c.state === "consumed" ? "This code has already been paid" : "This code is already withdrawn");
  await withTx(d.db, async (tx) => {
    await tx.query("UPDATE payment_codes SET state='revoked', revoked_at=now(), revoked_by=$2 WHERE id=$1 AND state='issued'", [codeId, actor.userId]);
    await audit(tx, actor.userId, "code.revoke", codeId, { merchantId: c.merchant_id, viaAdmin: actor.admin });
  });
  return { ok: true };
}

/** Renames a code or changes how its sticker prints. The signed payload is untouched. */
export async function updateCode(d: Deps, actor: Actor, codeId: string, patch: { name?: string; design?: StickerDesign }) {
  const c = await ownedCode(d, actor, codeId);
  if (patch.design && c.kind !== "static") throw unprocessable("NOT_A_STICKER", "Only printed codes have a sticker design");
  await d.db.query("UPDATE payment_codes SET name = COALESCE($2, name), design = COALESCE($3, design) WHERE id = $1",
    [codeId, patch.name ?? null, patch.design ? JSON.stringify(patch.design) : null]);
  await audit(d.db, actor.userId, "code.update", codeId, { fields: Object.keys(patch), viaAdmin: actor.admin });
  const r = await d.db.query<{ name: string | null; design: StickerDesign | null }>("SELECT name, design FROM payment_codes WHERE id=$1", [codeId]);
  return { id: codeId, ...r.rows[0]! };
}

/** U1: one-time code for a USSD merchant. The OTP goes only to the merchant's registered phone. */
export async function issueUssdOtp(d: Deps, merchant: MerchantRow, till: TillRow, amount: number) {
  checkAmount(d, amount);
  for (let i = 0; i < 5; i++) {
    const otp = sixDigits();
    const hash = otpHash(d.cfg.OTP_PEPPER, `ussd:${merchant.id}`, otp);
    const exp = d.now() + d.cfg.USSD_OTP_TTL_SECONDS;
    try {
      await d.db.query(
        `INSERT INTO payment_codes (till_id, merchant_id, kind, nonce, amount, reference, otp_hash, expires_at)
         VALUES ($1,$2,'ussd_otp',$3,$4,$5,$6,to_timestamp($7))`,
        [till.id, merchant.id, randomNonce(), amount, `U${Date.now().toString(36).toUpperCase()}`, hash, exp]);
      return { otp, expiresAt: exp };
    } catch (e) {
      if ((e as { code?: string }).code === "23505") continue; // same live OTP already exists for this merchant: draw again
      throw e;
    }
  }
  throw new Error("could not allocate a one-time code");
}

export interface ResolvedCode {
  codeId: string;
  kind: "static" | "dynamic" | "ussd_otp";
  amount: number | null;
  reference: string | null;
  expiresAt: number;
  maxAmount: number;
  merchant: {
    code: string; name: string; legalName: string | null; photoUrl: string | null; area: string | null; city: string;
    kind: "fixed" | "mobile"; tier: "standard" | "static_only"; monthsActive: number; isNew: boolean; verified: boolean;
  };
  till: { label: string; geohash: string };
  /** Shown above the confirm button. */
  warnings: string[];
}

export class CodeRejected extends AppError {
  constructor(readonly reason: VerifyResult | "REJECT_REPLAY" | "REJECT_REVOKED" | "REJECT_UNKNOWN_CODE" | "REJECT_MERCHANT_INACTIVE" | "REJECT_MISMATCH", msg: string) {
    super(422, reason, msg);
  }
}

const REASON_TEXT: Record<string, string> = {
  REJECT_UNSIGNED: "This QR code is not a signed payment code. Do not pay with it.",
  REJECT_SIGNATURE: "This QR code has been tampered with. Do not pay with it.",
  REJECT_EXPIRED: "This payment code has expired. Ask the cashier for a new one.",
  REJECT_UNKNOWN_KID: "This QR code was not issued by a trusted provider.",
  REJECT_AMOUNT: "This payment code has an invalid amount.",
  REJECT_FORMAT: "This is not a payment code.",
  REJECT_CRC: "This QR code is damaged. Try scanning again.",
  REJECT_LENGTH: "This is not a payment code.",
};

async function profileFor(d: Deps, merchantId: string, tillId: string) {
  const r = await d.db.query(
    `SELECT row_to_json(m) AS merchant, row_to_json(t) AS till FROM merchants m JOIN tills t ON t.merchant_id = m.id WHERE m.id=$1 AND t.id=$2`,
    [merchantId, tillId]);
  const row = r.rows[0];
  if (!row) throw new CodeRejected("REJECT_UNKNOWN_CODE", "This code is not registered.");
  return { merchant: row.merchant as MerchantRow, till: row.till as TillRow };
}

function shape(d: Deps, code: { id: string; kind: ResolvedCode["kind"]; amount: number | null; reference: string | null; exp: number }, m: MerchantRow, t: TillRow): ResolvedCode {
  if (m.status !== "active") throw new CodeRejected("REJECT_MERCHANT_INACTIVE", "This merchant is suspended. Do not pay.");
  const ageDays = (Date.now() - new Date(m.verified_at ?? m.created_at).getTime()) / 86400000;
  const isNew = ageDays < d.cfg.NEW_MERCHANT_DAYS;
  const warnings: string[] = [];
  if (code.kind === "static") warnings.push("Printed code. Check the shop name and photo match the shop in front of you.");
  if (isNew) warnings.push("New merchant on the platform.");
  const maxAmount = code.kind === "static" || m.tier === "static_only" ? d.cfg.STATIC_TIER_CAP_UGX : d.cfg.MAX_PAYMENT_UGX;
  return {
    codeId: code.id, kind: code.kind, amount: code.amount, reference: code.reference, expiresAt: code.exp, maxAmount,
    merchant: {
      code: m.code, name: m.trading_name, legalName: m.legal_name, photoUrl: m.photo_url, area: t.area, city: t.city,
      kind: m.kind, tier: m.tier, monthsActive: Math.floor(ageDays / 30), isNew, verified: !!m.verified_at,
    },
    till: { label: t.label, geohash: t.geohash },
    warnings,
  };
}

/** Online verification (spec V16): signature, expiry, registry lookup, nonce state, amount at issue. */
export async function resolvePayload(d: Deps, payload: string): Promise<ResolvedCode & { decoded: DecodedCode }> {
  const out = verifyE(payload, d.keyRing, d.now(), { gui: d.cfg.SMQR_GUI });
  if (out.result !== "ACCEPT" || !out.code) throw new CodeRejected(out.result, REASON_TEXT[out.result] ?? "Invalid code");
  const c = out.code;
  const r = await d.db.query<{ id: string; kind: "static" | "dynamic"; amount: number | null; reference: string | null; state: string; merchant_id: string; till_id: string; mcode: string; exp: number }>(
    `SELECT pc.id, pc.kind, pc.amount, pc.reference, pc.state, pc.merchant_id, pc.till_id, m.code AS mcode, extract(epoch FROM pc.expires_at)::bigint AS exp
     FROM payment_codes pc JOIN merchants m ON m.id = pc.merchant_id WHERE pc.nonce = $1`, [c.nonce]);
  const row = r.rows[0];
  if (!row) throw new CodeRejected("REJECT_UNKNOWN_CODE", "This code was not issued by this platform.");
  // The signed fields must match what we recorded at issue.
  if (row.mcode !== c.merchantId || row.kind !== c.kind || (row.amount ?? null) !== (c.amount ?? null) || (row.kind === "dynamic" && row.reference !== c.reference)) {
    throw new CodeRejected("REJECT_MISMATCH", "This code does not match our records. Do not pay.");
  }
  if (row.state === "consumed") throw new CodeRejected("REJECT_REPLAY", "This code has already been paid. Ask the cashier for a new one.");
  if (row.state === "revoked") throw new CodeRejected("REJECT_REVOKED", "This code has been withdrawn by the merchant.");
  const { merchant, till } = await profileFor(d, row.merchant_id, row.till_id);
  return { ...shape(d, { id: row.id, kind: row.kind, amount: row.amount, reference: row.reference, exp: row.exp }, merchant, till), decoded: c };
}

/** U1 lookup: merchant code + 6-digit OTP. Attempts are limited per merchant to stop guessing. */
export async function resolveUssdOtp(d: Deps, merchantCode: string, otp: string): Promise<ResolvedCode> {
  const key = `u1:tries:${merchantCode}`;
  const tries = await d.redis.incr(key);
  if (tries === 1) await d.redis.expire(key, 600);
  if (tries > 10) throw new AppError(429, "TOO_MANY_ATTEMPTS", "Too many wrong codes for this merchant. Wait 10 minutes.");
  const m = (await d.db.query<MerchantRow>("SELECT * FROM merchants WHERE code = $1", [merchantCode])).rows[0];
  if (!m || !/^\d{6}$/.test(otp)) throw new CodeRejected("REJECT_UNKNOWN_CODE", "Merchant code or one-time code is wrong.");
  const hash = otpHash(d.cfg.OTP_PEPPER, `ussd:${m.id}`, otp);
  const r = await d.db.query<{ id: string; amount: number; reference: string; till_id: string; exp: number; state: string }>(
    `SELECT id, amount, reference, till_id, state, extract(epoch FROM expires_at)::bigint AS exp FROM payment_codes
     WHERE merchant_id = $1 AND kind = 'ussd_otp' AND otp_hash = $2 ORDER BY created_at DESC LIMIT 1`, [m.id, hash]);
  const row = r.rows[0];
  if (!row) throw new CodeRejected("REJECT_UNKNOWN_CODE", "Merchant code or one-time code is wrong.");
  if (row.state !== "issued") throw new CodeRejected("REJECT_REPLAY", "This one-time code has already been used.");
  if (d.now() > row.exp) throw new CodeRejected("REJECT_EXPIRED", "This one-time code has expired.");
  await d.redis.del(key);
  const { till } = await profileFor(d, m.id, row.till_id);
  return shape(d, { id: row.id, kind: "ussd_otp", amount: row.amount, reference: row.reference, exp: row.exp }, m, till);
}
