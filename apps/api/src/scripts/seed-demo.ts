/**
 * Demo data for the admin portal and the merchant screens (development only): eight more shops, thirty
 * customers, printed stickers issued through the real code path, and 45 days of payments with ledger
 * entries, so lists, totals, balances and charts all have something true to show.
 * Run after `make api-seed`. Running it twice adds another 45 days of payments; reset the database to start over.
 */
import { randomBytes, randomUUID } from "node:crypto";
import { loadConfig } from "../config.js";
import { createDeps } from "../container.js";
import { withTx } from "../db/pool.js";
import { issueStatic } from "../modules/codes.js";
import { postCollection, postHold } from "../modules/ledger.js";
import { verifyMerchant } from "../modules/merchants.js";

const cfg = loadConfig();
if (cfg.NODE_ENV === "production") throw new Error("seed-demo is for development only");
const d = createDeps(cfg);

// Deterministic randomness, so every run of a fresh database looks the same.
let seed = 20261214;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = <T>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)]!;

const admin = (await d.db.query<{ id: string }>("SELECT id FROM users WHERE role='admin' ORDER BY created_at LIMIT 1")).rows[0]?.id;
if (!admin) throw new Error("Run `make api-seed` first: no admin user");

const user = async (phone: string, name: string, role: string) =>
  (await d.db.query<{ id: string }>(
    "INSERT INTO users (phone, display_name, role) VALUES ($1,$2,$3) ON CONFLICT (phone) DO UPDATE SET display_name=COALESCE(users.display_name, EXCLUDED.display_name) RETURNING id",
    [phone, name, role])).rows[0]!.id;

const SHOPS = [
  ["Mama Rose Chapati", "+256701100201", 0.3326, 32.5686, "Wandegeya", true],
  ["Wandegeya Pharmacy", "+256701100202", 0.3341, 32.5702, "Wandegeya", true],
  ["Kasubi Hardware", "+256701100203", 0.3290, 32.5520, "Kasubi", true],
  ["Nakasero Fresh Juice", "+256701100204", 0.3240, 32.5790, "Nakasero", true],
  ["Boda Fuel Point", "+256701100205", 0.3480, 32.5900, "Kamwokya", true],
  ["Kikoni Phone Repairs", "+256701100206", 0.3350, 32.5640, "Kikoni", true],
  ["Ntinda Butchery", "+256701100207", 0.3550, 32.6160, "Ntinda", false],
  ["Bwaise Salon", "+256701100208", 0.3530, 32.5590, "Bwaise", false],
] as const;

for (const [name, phone, lat, lon, area, verify] of SHOPS) {
  const owner = await user(phone, name.split(" ")[0]!, "merchant");
  if ((await d.db.query("SELECT 1 FROM merchants WHERE owner_user_id=$1", [owner])).rows[0]) continue;
  const m = (await d.db.query<{ id: string }>(
    "INSERT INTO merchants (owner_user_id, trading_name, payout_phone, alert_phone) VALUES ($1,$2,$3,$3) RETURNING id", [owner, name, phone])).rows[0]!;
  if (verify) await verifyMerchant(d, admin, m.id, { legalName: `${name.toUpperCase()} LTD`, photoUrl: "https://example.org/shop.jpg", till: { label: "T1", city: "Kampala", area, lat, lon } });
}

const FIRST = ["Amina", "Brian", "Grace", "Joseph", "Sarah", "Ivan", "Esther", "Moses", "Patience", "Ronald", "Joan", "Isaac", "Mercy", "Daniel", "Florence"];
const LAST = ["Nalwoga", "Okello", "Namubiru", "Ssemakula", "Atim", "Mugisha", "Nakato", "Kizza", "Akello", "Tumusiime"];
const customers: { id: string; phone: string }[] = [];
for (let i = 0; i < 30; i++) {
  const phone = `+2567${pick(["72", "01", "52", "83", "77"])}${String(500100 + i * 37).padStart(6, "0")}`;
  customers.push({ id: await user(phone, `${pick(FIRST)} ${pick(LAST)}`, "customer"), phone });
}

const shops = (await d.db.query<{ merchant_id: string; till_id: string; label: string; verified_at: Date }>(
  `SELECT m.id AS merchant_id, t.id AS till_id, t.label, m.verified_at FROM merchants m JOIN tills t ON t.merchant_id = m.id WHERE m.status='active'`)).rows;

// Printed stickers, through the real issuing path (signed payloads, audit entries).
const DESIGNS = [
  { template: "card", color: "green", headline: "Scan to pay", showTill: true, size: "medium" },
  { template: "poster", color: "blue", headline: "Pay with SMQR here", showTill: true, size: "large" },
  { template: "minimal", color: "ink", headline: "Scan to pay", showTill: false, size: "small" },
  { template: "card", color: "red", headline: "Lipa hapa", showTill: true, size: "medium" },
  { template: "poster", color: "purple", headline: "Scan & pay", showTill: true, size: "medium" },
] as const;
const stickers = new Map<string, string>();
for (const [i, s] of shops.entries()) {
  const live = (await d.db.query<{ id: string }>("SELECT id FROM payment_codes WHERE till_id=$1 AND kind='static' AND state='issued'", [s.till_id])).rows[0];
  if (live) { stickers.set(s.till_id, live.id); continue; }
  if (i % 3 === 0) await issueStatic(d, { userId: admin, admin: true }, s.till_id, { name: "First sticker", design: { ...DESIGNS[(i + 2) % DESIGNS.length]! } });
  const r = await issueStatic(d, { userId: admin, admin: true }, s.till_id, { name: `Till ${s.label} counter`, design: { ...DESIGNS[i % DESIGNS.length]! } });
  stickers.set(s.till_id, r.id);
}

// Give the shops a history: verified weeks ago, first sticker then, a replacement twelve days later where there is one.
await d.db.query(`UPDATE merchants SET created_at = now() - make_interval(days => 48 + (abs(hashtext(id::text)) % 10)),
  verified_at = now() - make_interval(days => 47 + (abs(hashtext(id::text)) % 10)) WHERE status='active' AND verified_at > now() - interval '1 day'`);
await d.db.query(`UPDATE users SET created_at = now() - make_interval(days => 50 + (abs(hashtext(id::text)) % 20)) WHERE created_at > now() - interval '1 day'`);
await d.db.query(`WITH s AS (
    SELECT pc.id, m.verified_at, row_number() OVER (PARTITION BY pc.till_id ORDER BY pc.created_at) AS n, count(*) OVER (PARTITION BY pc.till_id) AS total
    FROM payment_codes pc JOIN merchants m ON m.id = pc.merchant_id WHERE pc.kind='static' AND pc.created_at > now() - interval '1 day')
  UPDATE payment_codes pc SET
    created_at = CASE WHEN s.n = 1 THEN s.verified_at ELSE s.verified_at + interval '12 days' END,
    revoked_at = CASE WHEN pc.state='revoked' THEN s.verified_at + interval '12 days' ELSE pc.revoked_at END
  FROM s WHERE s.id = pc.id`);
shops.splice(0, shops.length, ...(await d.db.query<{ merchant_id: string; till_id: string; label: string; verified_at: Date }>(
  `SELECT m.id AS merchant_id, t.id AS till_id, t.label, m.verified_at FROM merchants m JOIN tills t ON t.merchant_id = m.id WHERE m.status='active'`)).rows);

const AMOUNTS = [1000, 1500, 2000, 3500, 4500, 5000, 7000, 8000, 12000, 15000, 22000, 32000, 45000, 85000];
const DAY = 86_400_000;
let made = 0;
for (let day = 44; day >= 0; day--) {
  const perDay = Math.round(4 + rnd() * 10 + (44 - day) * 0.25);
  for (let k = 0; k < perDay; k++) {
    const s = pick(shops);
    const c = pick(customers);
    const at = new Date(Date.now() - day * DAY - Math.floor(rnd() * (day === 0 ? 6 : 13)) * 3_600_000 - Math.floor(rnd() * 3_600_000));
    if (at < s.verified_at) continue;
    const amount = pick(AMOUNTS);
    const fee = Math.round(amount * 0.01);
    const roll = rnd();
    const status = day === 0 && k < 2 ? "pending" : roll < 0.86 ? "succeeded" : roll < 0.95 ? "failed" : roll < 0.98 ? "held" : "reversed";
    await withTx(d.db, async (tx) => {
      let codeId = stickers.get(s.till_id)!;
      let codeKind = "static";
      const stickerAt = (await tx.query<{ created_at: Date }>("SELECT created_at FROM payment_codes WHERE id=$1", [codeId])).rows[0]!.created_at;
      if (rnd() < 0.45 || at < stickerAt) {
        const n = await tx.query<{ c: number }>("SELECT count(*)::int AS c FROM payment_codes WHERE till_id=$1 AND kind='dynamic'", [s.till_id]);
        codeId = (await tx.query<{ id: string }>(
          `INSERT INTO payment_codes (till_id, merchant_id, kind, nonce, amount, reference, expires_at, state, consumed_at, created_at, issued_by)
           VALUES ($1,$2,'dynamic',$3,$4,$5,$6,'consumed',$6,$7,(SELECT owner_user_id FROM merchants WHERE id=$2)) RETURNING id`,
          [s.till_id, s.merchant_id, randomBytes(8).toString("hex"), amount, `${s.label}-${String(n.rows[0]!.c + 1).padStart(4, "0")}`, new Date(at.getTime() + 120_000), at])).rows[0]!.id;
        codeKind = "dynamic";
      }
      const id = randomUUID();
      await tx.query(
        `INSERT INTO payments (id, code_id, merchant_id, till_id, payer_user_id, payer_phone, amount, fee, status, provider, idempotency_key,
           location_check, confirmed_shop, failure_reason, created_at, updated_at, completed_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'fake',$10,$11,true,$12,$13,$13,$14)`,
        [id, codeId, s.merchant_id, s.till_id, c.id, c.phone, amount, fee, status, randomBytes(12).toString("hex"),
         rnd() < 0.8 ? "match" : codeKind === "static" ? "unchecked" : "match",
         status === "failed" ? pick(["Customer cancelled the PIN prompt", "Not enough money on the wallet", "PIN prompt timed out"]) : null,
         at, status === "pending" ? null : new Date(at.getTime() + 20_000)]);
      if (status === "succeeded" || status === "held") await postCollection(tx, { id, merchantId: s.merchant_id, amount, fee });
      if (status === "held") {
        await postHold(tx, { id, merchantId: s.merchant_id, amount, fee });
        await tx.query("INSERT INTO fraud_reports (kind, reporter_id, payment_id, merchant_id, details, created_at) VALUES ('wrong_shop',$1,$2,$3,$4,$5)",
          [c.id, id, s.merchant_id, "The name on my phone was not the shop I was standing at.", new Date(at.getTime() + 600_000)]);
      }
    });
    made++;
  }
}
console.log(`demo data: ${shops.length} active shops, ${customers.length} customers, ${made} payments.`);
await d.db.end(); d.redis.disconnect();
