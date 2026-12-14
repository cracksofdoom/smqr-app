/**
 * USSD menus (Africa's Talking style: POST sessionId, phoneNumber, text; reply "CON ..." or "END ...").
 * Merchants without smartphones create per-sale one-time codes (U1). Customers on feature phones pay with
 * merchant code + one-time code, and see the verified name and area before confirming.
 */
import type { Deps } from "../deps.js";
import { formatUgx } from "../lib/notify.js";
import { normalizeUgPhone } from "../lib/validation.js";
import { issueUssdOtp, resolveUssdOtp, type MerchantRow, type TillRow } from "./codes.js";
import { initiatePayment, reportPaidGotNothing } from "./payments.js";
import { availableBalance } from "./payouts.js";
import { AppError } from "../lib/errors.js";

export async function handleUssd(d: Deps, inp: { sessionId: string; phoneNumber: string; text: string }): Promise<string> {
  const phone = normalizeUgPhone(inp.phoneNumber);
  if (!phone) return "END Number not supported.";
  const steps = inp.text === "" ? [] : inp.text.split("*");
  const m = (await d.db.query<MerchantRow>(
    "SELECT m.* FROM merchants m JOIN users u ON u.id=m.owner_user_id WHERE (u.phone=$1 OR m.alert_phone=$1) AND m.status='active' LIMIT 1", [phone])).rows[0];
  try {
    return m ? await merchantMenu(d, m, steps) : await customerMenu(d, phone, inp.sessionId, steps);
  } catch (e) {
    if (e instanceof AppError) return `END ${e.message}`;
    d.log.error({ err: (e as Error).message }, "ussd error");
    return "END Service unavailable. Try again later.";
  }
}

async function merchantMenu(d: Deps, m: MerchantRow, s: string[]): Promise<string> {
  const till = (await d.db.query<TillRow>("SELECT * FROM tills WHERE merchant_id=$1 AND active ORDER BY created_at LIMIT 1", [m.id])).rows[0];
  if (!till) return "END No active till. Contact support.";
  if (s.length === 0) return `CON ${m.trading_name} (${m.code})\n1. New sale\n2. Customer paid, I got nothing\n3. Balance`;
  if (s[0] === "1") {
    if (s.length === 1) return "CON Enter amount in UGX:";
    const amount = Number(s[1]);
    if (!/^[1-9][0-9]{0,9}$/.test(s[1] ?? "")) return "END Invalid amount.";
    const { otp, expiresAt } = await issueUssdOtp(d, m, till, amount);
    const mins = Math.round(d.cfg.USSD_OTP_TTL_SECONDS / 60);
    await d.jobs.enqueue("notify.sms", { to: m.alert_phone, text: `Sale code ${otp} for ${formatUgx(amount)}. Customer pays merchant ${m.code} with this code. Valid ${mins} min, one use.`, expiresAt });
    return `END Sale code ${otp} for ${formatUgx(amount)}. Also sent by SMS. Valid ${mins} min.`;
  }
  if (s[0] === "2") {
    const r = await reportPaidGotNothing(d, m.owner_user_id, till.id, "via USSD");
    return `END Report received. ${r.flaggedMerchants} suspicious account(s) flagged. We will call you.`;
  }
  if (s[0] === "3") {
    const b = await availableBalance(d, m.id);
    return `END Balance ${formatUgx(b.owed)}. Available now ${formatUgx(b.available)}.`;
  }
  return "END Invalid choice.";
}

async function customerMenu(d: Deps, phone: string, sessionId: string, s: string[]): Promise<string> {
  if (s.length === 0) return "CON SMQR Pay\n1. Pay a merchant";
  if (s[0] !== "1") return "END Invalid choice.";
  if (s.length === 1) return "CON Enter merchant code (e.g. MRC000123):";
  const code = (s[1] ?? "").toUpperCase();
  if (s.length === 2) return "CON Enter the 6-digit sale code from the cashier:";
  const otp = s[2] ?? "";
  const r = await resolveUssdOtp(d, code, otp);
  if (s.length === 3) {
    const where = [r.merchant.area, r.merchant.city].filter(Boolean).join(", ");
    return `CON Pay ${formatUgx(r.amount!)} to ${r.merchant.name.toUpperCase()}, ${where}?\n1. Yes\n2. No, wrong shop`;
  }
  if (s[3] !== "1") return "END Payment cancelled. Do not pay this code if the shop name is wrong.";
  const user = (await d.db.query<{ id: string }>(
    "INSERT INTO users (phone) VALUES ($1) ON CONFLICT (phone) DO UPDATE SET phone=EXCLUDED.phone RETURNING id", [phone])).rows[0]!;
  const p = await initiatePayment(d, {
    payerUserId: user.id, payerPhone: phone, idempotencyKey: `ussd-${sessionId}`.slice(0, 64),
    source: { merchantCode: code, otp }, confirmedShop: true, locationCheck: "unchecked",
  });
  return p.status === "failed" ? "END Payment could not start. Try again." : "END Approve the mobile money prompt on your phone with your PIN.";
}
