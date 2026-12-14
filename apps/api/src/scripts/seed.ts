/**
 * Development seed: an admin, a verified merchant "Kato General Store" (Wandegeya) with till T1,
 * and a second merchant used for the look-alike sticker test. Refuses to run in production.
 */
import { loadConfig } from "../config.js";
import { createDeps } from "../container.js";
import { verifyMerchant } from "../modules/merchants.js";

const cfg = loadConfig();
if (cfg.NODE_ENV === "production") throw new Error("seed is for development only");
const d = createDeps(cfg);
const user = async (phone: string, name: string, role: string) =>
  (await d.db.query<{ id: string }>("INSERT INTO users (phone, display_name, role) VALUES ($1,$2,$3) ON CONFLICT (phone) DO UPDATE SET role=EXCLUDED.role RETURNING id", [phone, name, role])).rows[0]!.id;

const admin = await user("+256700000001", "KYC Admin", "admin");
const kato = await user("+256772000123", "Kato", "merchant");
const other = await user("+256752000999", "Other", "merchant");
for (const [owner, name, phone, lat, lon, area] of [
  [kato, "Kato General Store", "+256772000123", 0.3337, 32.5717, "Wandegeya"],
  [other, "Kato Genaral Store", "+256752000999", 0.3553, 32.6170, "Ntinda"],
] as const) {
  const exists = await d.db.query("SELECT 1 FROM merchants WHERE owner_user_id=$1", [owner]);
  if (exists.rows[0]) continue; // already seeded
  const m = (await d.db.query<{ id: string }>(
    "INSERT INTO merchants (owner_user_id, trading_name, payout_phone, alert_phone) VALUES ($1,$2,$3,$3) RETURNING id", [owner, name, phone])).rows[0];
  if (m) await verifyMerchant(d, admin, m.id, { legalName: `${name.toUpperCase()} LTD`, photoUrl: "https://example.org/shop.jpg", till: { label: "T1", city: "Kampala", area, lat, lon } });
}
console.log("seeded. Admin phone +256700000001, merchant +256772000123. Sign in with OTP (printed by the console SMS sender).");
await d.db.end(); d.redis.disconnect();
