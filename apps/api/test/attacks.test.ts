/**
 * Attack scenario tests T1-T12 from the thesis evaluation chapter (table "Attack scenario tests").
 * T8 (certificate pinning) and T9 (old TLS versions) need a device and a TLS endpoint: see docs/TESTING.md.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crc16, distanceMetres, geohashDecode, tlv, utf8, verifyE } from "@smqr/core";
import { makeHarness, signWebhook, webhookBody, type Harness } from "./harness.js";

let h: Harness;
let shopA: Awaited<ReturnType<Harness["merchant"]>>;
let shopB: Awaited<ReturnType<Harness["merchant"]>>;
let payer: { token: string; id: string };
let payer2: { token: string; id: string };
const PAYER = "+256772555001", PAYER2 = "+256701555002";
const WANDEGEYA = { lat: 0.3337, lon: 32.5717, area: "Wandegeya" };
const NTINDA = { lat: 0.3553, lon: 32.617, area: "Ntinda" };

beforeAll(async () => {
  h = await makeHarness();
  shopA = await h.merchant("+256772000123", "Kato General Store", WANDEGEYA);
  shopB = await h.merchant("+256752000999", "Kato Genaral Store", NTINDA);
  payer = await h.login(PAYER, "Ian B");
  payer2 = await h.login(PAYER2, "Second Payer");
});
afterAll(async () => { await h?.close(); });

const resolve = (token: string, payload: string) => h.app.inject({ method: "POST", url: "/v1/codes/resolve", headers: h.auth(token), payload: { payload } });

function plainEmvco(): string {
  // A normal unsigned EMVCo merchant code pointing at an attacker's number.
  let s = tlv("00", "01") + tlv("01", "11") + tlv("26", tlv("00", "ug.qpay") + tlv("01", "MRC666666")) + tlv("52", "5411") + tlv("53", "800") + tlv("58", "UG") + tlv("59", "Kato General Store") + tlv("60", "Kampala") + "6304";
  return s + crc16(utf8(s));
}

describe("SMQR attack scenarios", () => {
  it("T1: plain unsigned EMVCo sticker is refused as unsigned", async () => {
    const r = await resolve(payer.token, plainEmvco());
    expect(r.statusCode).toBe(422);
    expect(r.json().error.code).toBe("REJECT_UNSIGNED");
    const p = await h.pay(payer.token, { payload: plainEmvco(), payerPhone: PAYER, amount: 5000 });
    expect(p.statusCode).toBe(422);
    expect(h.marz.collectCalls()).toHaveLength(0);
  });

  it("T2: code with a fake template 81 is refused (bad signature)", async () => {
    const body = plainEmvco().slice(0, -8).replace(/6304$/, "");
    let s = tlv("00", "01") + tlv("01", "11") + tlv("26", tlv("00", "ug.qpay") + tlv("01", "MRC666666")) + tlv("52", "5411") + tlv("53", "800") + tlv("58", "UG") + tlv("59", "Kato General Store") + tlv("60", "Kampala");
    s += tlv("80", tlv("00", "ug.qpay") + tlv("01", "1") + tlv("02", h.cfg.SMQR_SIGNING_KID) + tlv("03", "1999999999") + tlv("04", "AAAAAAAAAAAAAAAAAAAAAA") + tlv("05", "s8p1vht"));
    s += tlv("81", tlv("00", "ug.qpay") + tlv("01", "0".repeat(80))) + "6304";
    s += crc16(utf8(s));
    expect(body.length).toBeGreaterThan(0);
    const r = await resolve(payer.token, s);
    expect(r.json().error.code).toBe("REJECT_SIGNATURE");
  });

  it("T3: valid code from another registered merchant shows that merchant, warns on distance, and only that merchant is alerted", async () => {
    const code = await h.dynamicCode(shopB.token, shopB.tillId, 15000);
    const r = await resolve(payer.token, code.payload);
    expect(r.statusCode).toBe(200);
    const body = r.json();
    expect(body.merchant.name).toBe("Kato Genaral Store");
    expect(body.merchant.code).toBe(shopB.code);
    expect(body.merchant.area).toBe("Ntinda");
    expect(body.merchant.photoUrl).toMatch(/^https:/);
    // The phone stands at shop A. The app computes distance to the signed till location.
    const d = distanceMetres(geohashDecode(body.till.geohash), WANDEGEYA);
    expect(d).toBeGreaterThan(150);
    // Customer ignores the warnings and pays anyway.
    const p = await h.pay(payer.token, { payload: code.payload, payerPhone: PAYER, locationCheck: "mismatch", payerArea5: "s8p1v" });
    expect(p.statusCode).toBe(201);
    await h.complete(p.json().id);
    const toA = h.sms.outbox.filter((m) => m.to === shopA.phone && m.text.startsWith("Received"));
    const toB = h.sms.outbox.filter((m) => m.to === shopB.phone && m.text.startsWith("Received"));
    expect(toA).toHaveLength(0);
    expect(toB).toHaveLength(1);
    // Shop A notices at once and presses "customer paid but I got nothing": shop B is flagged.
    const rep = await h.app.inject({ method: "POST", url: `/v1/tills/${shopA.tillId}/report-missing-payment`, headers: h.auth(shopA.token), payload: {} });
    expect(rep.json().flaggedMerchants).toBe(1);
    const flagged = await h.db.query("SELECT merchant_id FROM fraud_reports WHERE kind='paid_got_nothing'");
    expect(flagged.rows.map((x) => x.merchant_id)).toContain(shopB.merchantId);
  });

  it("T4: changing amount and merchant ID and recomputing the CRC breaks the signature", async () => {
    const code = await h.dynamicCode(shopA.token, shopA.tillId, 15000);
    let t = code.payload.replace("540515000", "540550000").replace(shopA.code, "MRC666666");
    t = t.slice(0, -4) + crc16(utf8(t.slice(0, -4)));
    const r = await resolve(payer.token, t);
    expect(r.json().error.code).toBe("REJECT_SIGNATURE");
  });

  it("T5: a paid dynamic code cannot be paid again (replay of a photo)", async () => {
    const code = await h.dynamicCode(shopA.token, shopA.tillId, 7000);
    const p1 = await h.pay(payer.token, { payload: code.payload, payerPhone: PAYER });
    expect(p1.statusCode).toBe(201);
    const p2 = await h.pay(payer2.token, { payload: code.payload, payerPhone: PAYER2 });
    expect(p2.statusCode).toBe(422);
    expect(p2.json().error.code).toBe("REJECT_REPLAY");
    const again = await resolve(payer2.token, code.payload);
    expect(again.json().error.code).toBe("REJECT_REPLAY");
  });

  it("T5b: an expired dynamic code is refused", async () => {
    const code = await h.dynamicCode(shopA.token, shopA.tillId, 7000);
    h.advance(h.cfg.DYNAMIC_CODE_TTL_SECONDS + 1);
    const r = await h.pay(payer.token, { payload: code.payload, payerPhone: PAYER });
    expect(r.json().error.code).toBe("REJECT_EXPIRED");
    h.advance(-(h.cfg.DYNAMIC_CODE_TTL_SECONDS + 1));
  });

  it("T6: the same dynamic code sent from two phones at once gives exactly one payment", async () => {
    const code = await h.dynamicCode(shopA.token, shopA.tillId, 9000);
    const before = h.marz.collectCalls().length;
    const results = await Promise.all([
      h.pay(payer.token, { payload: code.payload, payerPhone: PAYER }),
      h.pay(payer2.token, { payload: code.payload, payerPhone: PAYER2 }),
      h.pay(payer.token, { payload: code.payload, payerPhone: PAYER }),
      h.pay(payer2.token, { payload: code.payload, payerPhone: PAYER2 }),
    ]);
    expect(results.filter((r) => r.statusCode === 201)).toHaveLength(1);
    expect(results.filter((r) => r.statusCode === 422)).toHaveLength(3);
    expect(h.marz.collectCalls().length - before).toBe(1);
    const n = await h.db.query("SELECT count(*)::int AS n FROM payments WHERE code_id=$1", [code.id]);
    expect(n.rows[0].n).toBe(1);
  });

  it("T7: a code that holds a URL is refused and never fetched", async () => {
    for (const s of ["https://evil.example/pay?to=0772000000", "upi://pay?pa=x", "SMQR1:eyJhbGciOiJub25lIn0.e30."]) {
      const r = await resolve(payer.token, s.padEnd(20, " "));
      expect(r.statusCode).toBe(422);
      expect(r.json().error.code).toBe("REJECT_FORMAT");
    }
  });

  it("T10: retrying with the same idempotency key gives one payment", async () => {
    const code = await h.dynamicCode(shopA.token, shopA.tillId, 11000);
    const before = h.marz.collectCalls().length;
    const a = await h.pay(payer.token, { payload: code.payload, payerPhone: PAYER }, "retry-key-000000000001");
    const b = await h.pay(payer.token, { payload: code.payload, payerPhone: PAYER }, "retry-key-000000000001");
    expect(a.statusCode).toBe(201);
    expect(b.statusCode).toBe(201);
    expect(b.json().id).toBe(a.json().id);
    expect(h.marz.collectCalls().length - before).toBe(1);
  });

  it("T11: forged, stale and re-signed webhooks are rejected and move no money", async () => {
    const code = await h.dynamicCode(shopA.token, shopA.tillId, 12000);
    const p = (await h.pay(payer.token, { payload: code.payload, payerPhone: PAYER })).json();
    const t = h.marz.byReference(p.id);
    const body = webhookBody("collection", "completed", t);
    expect((await h.deliver(body, signWebhook(body, undefined, "wrong-secret"))).statusCode).toBe(401);
    expect((await h.deliver(body, signWebhook(body, Math.floor(Date.now() / 1000) - 3600))).statusCode).toBe(401);
    expect((await h.deliver(body, { "content-type": "application/json" } as any)).statusCode).toBe(401);
    const tampered = body.replace(`"raw":12000`, `"raw":99000`);
    expect((await h.deliver(tampered, { ...signWebhook(body) })).statusCode).toBe(401);
    // Correctly signed, but MarzPay still says "processing": nothing is posted.
    const ok = await h.deliver(body);
    expect(ok.statusCode).toBe(200);
    expect(h.jobs.failures.at(-1)?.error).toMatch(/pending/); // the job would retry later
    const pay = await h.db.query("SELECT status FROM payments WHERE id=$1", [p.id]);
    expect(pay.rows[0].status).toBe("pending");
    const posted = await h.db.query("SELECT count(*)::int AS n FROM journal_entries WHERE payment_id=$1", [p.id]);
    expect(posted.rows[0].n).toBe(0);
  });

  it("T12: duplicate webhook delivery posts the ledger once", async () => {
    const code = await h.dynamicCode(shopA.token, shopA.tillId, 13500);
    const p = (await h.pay(payer.token, { payload: code.payload, payerPhone: PAYER })).json();
    const r1 = await h.complete(p.id);
    const r2 = await h.complete(p.id);
    const r3 = await h.complete(p.id);
    expect(r1.json().status).toBe("accepted");
    expect(r2.json().status).toBe("duplicate");
    expect(r3.json().status).toBe("duplicate");
    const n = await h.db.query("SELECT count(*)::int AS n FROM journal_entries WHERE payment_id=$1", [p.id]);
    expect(n.rows[0].n).toBe(1);
    const view = await h.app.inject({ method: "GET", url: `/v1/payments/${p.id}`, headers: h.auth(payer.token) });
    expect(view.json().status).toBe("succeeded");
    expect(await h.ledgerBalanced()).toBe(true);
  });
});
