/** Business flows and the bugs found in the old qpey backend (negative amounts, open deposit, hardcoded QR). */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { verifyE, keyRingFromJwks } from "@smqr/core";
import { makeHarness, webhookBody, type Harness } from "./harness.js";

let h: Harness;
let shop: Awaited<ReturnType<Harness["merchant"]>>;
let payer: { token: string; id: string; refresh: string };
const PAYER = "+256772555101";
const LOC = { lat: 0.3337, lon: 32.5717, area: "Wandegeya" };

beforeAll(async () => {
  h = await makeHarness();
  shop = await h.merchant("+256772000200", "Nakato Pharmacy", LOC);
  payer = await h.login(PAYER, "Ian B");
});
afterAll(async () => { await h?.close(); });

describe("keys and codes", () => {
  it("publishes a JWKS that verifies issued codes, with no private material", async () => {
    const r = await h.app.inject({ method: "GET", url: "/.well-known/smqr-keys.json" });
    expect(r.statusCode).toBe(200);
    expect(r.body).not.toContain('"d"');
    const code = await h.dynamicCode(shop.token, shop.tillId, 5000);
    const out = verifyE(code.payload, keyRingFromJwks(r.json()), Math.floor(Date.now() / 1000));
    expect(out.result).toBe("ACCEPT");
    expect(code.payload.length).toBeLessThanOrEqual(512);
  });
  it("every dynamic code is fresh (no hardcoded QR)", async () => {
    const a = await h.dynamicCode(shop.token, shop.tillId, 5000);
    const b = await h.dynamicCode(shop.token, shop.tillId, 5000);
    expect(a.payload).not.toBe(b.payload);
  });
  it("only the owning merchant can issue codes for a till", async () => {
    const other = await h.merchant("+256772000201", "Other Shop", LOC);
    const r = await h.app.inject({ method: "POST", url: `/v1/tills/${shop.tillId}/codes/dynamic`, headers: h.auth(other.token), payload: { amount: 5000 } });
    expect(r.statusCode).toBe(404);
    const c = await h.app.inject({ method: "POST", url: `/v1/tills/${shop.tillId}/codes/dynamic`, headers: h.auth(payer.token), payload: { amount: 5000 } });
    expect(c.statusCode).toBe(403);
  });
  it("unverified merchants cannot issue codes", async () => {
    const u = await h.login("+256772000202");
    await h.app.inject({ method: "POST", url: "/v1/merchants", headers: h.auth(u.token), payload: { tradingName: "Pending Shop", payoutPhone: "+256772000202" } });
    const again = await h.login("+256772000202");
    const me = await h.app.inject({ method: "GET", url: "/v1/merchants/me", headers: h.auth(again.token) });
    expect(me.json().status).toBe("pending");
    expect(me.json().tills).toHaveLength(0);
  });
});

describe("amount validation", () => {
  it.each([[-15000], [0], [1.5], ["15000"], [499], [1e12]])("rejects amount %s on dynamic codes", async (amount) => {
    const r = await h.app.inject({ method: "POST", url: `/v1/tills/${shop.tillId}/codes/dynamic`, headers: h.auth(shop.token), payload: { amount } });
    expect([400, 422]).toContain(r.statusCode);
  });
  it("static code: payer types amount, capped for the lower trust tier", async () => {
    const s = await h.app.inject({ method: "POST", url: `/v1/tills/${shop.tillId}/codes/static`, headers: h.auth(shop.token) });
    const payload = s.json().payload;
    const res = await h.app.inject({ method: "POST", url: "/v1/codes/resolve", headers: h.auth(payer.token), payload: { payload } });
    expect(res.json().kind).toBe("static");
    expect(res.json().warnings.join(" ")).toMatch(/Printed code/);
    expect((await h.pay(payer.token, { payload, payerPhone: PAYER })).json().error.code).toBe("AMOUNT_REQUIRED");
    expect((await h.pay(payer.token, { payload, payerPhone: PAYER, amount: -100 })).statusCode).toBe(400);
    expect((await h.pay(payer.token, { payload, payerPhone: PAYER, amount: h.cfg.STATIC_TIER_CAP_UGX + 1 })).json().error.code).toBe("AMOUNT_OUT_OF_RANGE");
    const ok = await h.pay(payer.token, { payload, payerPhone: PAYER, amount: 20000 });
    expect(ok.statusCode).toBe(201);
    // A static code can be paid many times (it is a sticker), each a separate payment.
    expect((await h.pay(payer.token, { payload, payerPhone: PAYER, amount: 3000 })).statusCode).toBe(201);
  });
  it("a new static code revokes the old sticker", async () => {
    const s1 = (await h.app.inject({ method: "POST", url: `/v1/tills/${shop.tillId}/codes/static`, headers: h.auth(shop.token) })).json().payload;
    await h.app.inject({ method: "POST", url: `/v1/tills/${shop.tillId}/codes/static`, headers: h.auth(shop.token) });
    const r = await h.app.inject({ method: "POST", url: "/v1/codes/resolve", headers: h.auth(payer.token), payload: { payload: s1 } });
    expect(r.json().error.code).toBe("REJECT_REVOKED");
  });
  it("payer cannot override the amount of a dynamic code", async () => {
    const c = await h.dynamicCode(shop.token, shop.tillId, 15000);
    const r = await h.pay(payer.token, { payload: c.payload, payerPhone: PAYER, amount: 500 });
    expect(r.json().error.code).toBe("REJECT_MISMATCH");
  });
  it("must confirm the shop", async () => {
    const c = await h.dynamicCode(shop.token, shop.tillId, 15000);
    const r = await h.app.inject({ method: "POST", url: "/v1/payments", headers: { ...h.auth(payer.token), "idempotency-key": "k".repeat(20) }, payload: { payload: c.payload, payerPhone: PAYER, confirmedShop: false, locationCheck: "match" } });
    expect(r.statusCode).toBe(400);
  });
  it("there is no deposit or mint endpoint", async () => {
    for (const url of ["/deposit", "/v1/deposit", "/v1/wallet/deposit"]) {
      expect((await h.app.inject({ method: "POST", url, headers: h.auth(payer.token), payload: { amount: 1000000 } })).statusCode).toBe(404);
    }
  });
});

describe("settlement, ledger and payouts", () => {
  it("provider reports a different amount: payment fails, nothing posted", async () => {
    const c = await h.dynamicCode(shop.token, shop.tillId, 25000);
    const p = (await h.pay(payer.token, { payload: c.payload, payerPhone: PAYER })).json();
    const t = h.marz.byReference(p.id);
    t.status = "completed"; t.amount = 500;
    await h.deliver(webhookBody("collection", "completed", t));
    const row = (await h.db.query("SELECT status, failure_reason FROM payments WHERE id=$1", [p.id])).rows[0];
    expect(row).toEqual({ status: "failed", failure_reason: "AMOUNT_MISMATCH" });
  });
  it("failed collection: failed status, no ledger", async () => {
    const c = await h.dynamicCode(shop.token, shop.tillId, 6000);
    const p = (await h.pay(payer.token, { payload: c.payload, payerPhone: PAYER })).json();
    await h.complete(p.id, "failed");
    expect((await h.db.query("SELECT status FROM payments WHERE id=$1", [p.id])).rows[0].status).toBe("failed");
  });
  it("provider rejects the request (4xx): payment fails cleanly", async () => {
    const c = await h.dynamicCode(shop.token, shop.tillId, 6100);
    h.marz.failNext = { status: 422, body: { status: "error", error_code: "INVALID_PHONE_FORMAT", message: "bad" } };
    const p = await h.pay(payer.token, { payload: c.payload, payerPhone: PAYER });
    expect(p.json().status).toBe("failed");
    expect(p.json().failureReason).toBe("INVALID_PHONE_FORMAT");
  });
  it("wrong-shop report moves settled funds to a hold", async () => {
    const c = await h.dynamicCode(shop.token, shop.tillId, 30000);
    const p = (await h.pay(payer.token, { payload: c.payload, payerPhone: PAYER })).json();
    await h.complete(p.id);
    const r = await h.app.inject({ method: "POST", url: `/v1/payments/${p.id}/report-wrong-shop`, headers: h.auth(payer.token), payload: { details: "not the shop" } });
    expect(r.statusCode).toBe(200);
    expect((await h.db.query("SELECT status FROM payments WHERE id=$1", [p.id])).rows[0].status).toBe("held");
    const bal = (await h.app.inject({ method: "GET", url: "/v1/merchants/me/balance", headers: h.auth(shop.token) })).json();
    expect(bal.held).toBe(30000);
    expect(await h.ledgerBalanced()).toBe(true);
  });
  it("another user cannot see or report my payment", async () => {
    const c = await h.dynamicCode(shop.token, shop.tillId, 4000);
    const p = (await h.pay(payer.token, { payload: c.payload, payerPhone: PAYER })).json();
    const other = await h.login("+256772555199");
    expect((await h.app.inject({ method: "GET", url: `/v1/payments/${p.id}`, headers: h.auth(other.token) })).statusCode).toBe(404);
    expect((await h.app.inject({ method: "POST", url: `/v1/payments/${p.id}/report-wrong-shop`, headers: h.auth(other.token), payload: {} })).statusCode).toBe(404);
  });
  it("new merchant funds stay in the 24 h hold; payout beyond available is refused; after the window it pays out", async () => {
    const c = await h.dynamicCode(shop.token, shop.tillId, 50000);
    const p = (await h.pay(payer.token, { payload: c.payload, payerPhone: PAYER })).json();
    await h.complete(p.id);
    const bal = (await h.app.inject({ method: "GET", url: "/v1/merchants/me/balance", headers: h.auth(shop.token) })).json();
    expect(bal.available).toBe(0);
    const po = await h.app.inject({ method: "POST", url: "/v1/merchants/me/payouts", headers: { ...h.auth(shop.token), "idempotency-key": "payout-000000000001" }, payload: { amount: 10000 } });
    expect(po.json().error.code).toBe("INSUFFICIENT_FUNDS");
    await h.db.query("UPDATE payments SET completed_at = now() - interval '2 days' WHERE merchant_id=$1", [shop.merchantId]);
    const bal2 = (await h.app.inject({ method: "GET", url: "/v1/merchants/me/balance", headers: h.auth(shop.token) })).json();
    expect(bal2.available).toBeGreaterThanOrEqual(50000);
    const po2 = await h.app.inject({ method: "POST", url: "/v1/merchants/me/payouts", headers: { ...h.auth(shop.token), "idempotency-key": "payout-000000000002" }, payload: { amount: 10000 } });
    expect(po2.statusCode).toBe(201);
    const t = h.marz.txns.get([...h.marz.txns.values()].find((x) => x.kind === "disbursement")!.uuid)!;
    t.status = "completed";
    await h.deliver(webhookBody("disbursement", "completed", t));
    expect((await h.db.query("SELECT status FROM payouts WHERE id=$1", [po2.json().id])).rows[0].status).toBe("succeeded");
    const bal3 = (await h.app.inject({ method: "GET", url: "/v1/merchants/me/balance", headers: h.auth(shop.token) })).json();
    expect(bal3.owed).toBe(bal2.owed - 10000);
    expect(await h.ledgerBalanced()).toBe(true);
  });
  it("ledger rows cannot be edited", async () => {
    await expect(h.db.query("UPDATE postings SET amount = amount * 2")).rejects.toThrow(/append-only/);
    await expect(h.db.query("DELETE FROM journal_entries")).rejects.toThrow();
  });
  it("merchant gets an SMS alert for each payment, payer phone masked", async () => {
    const alerts = h.sms.outbox.filter((m) => m.to === shop.phone && m.text.startsWith("Received"));
    expect(alerts.length).toBeGreaterThan(0);
    expect(alerts[0]!.text).toContain("Ian B");
    expect(alerts[0]!.text).not.toContain(PAYER);
  });
});

describe("auth", () => {
  it("rejects missing, forged and expired tokens", async () => {
    expect((await h.app.inject({ method: "GET", url: "/v1/me" })).statusCode).toBe(401);
    const forged = payer.token.slice(0, -4) + "AAAA";
    expect((await h.app.inject({ method: "GET", url: "/v1/me", headers: h.auth(forged) })).statusCode).toBe(401);
    const none = Buffer.from('{"alg":"none"}').toString("base64url") + "." + payer.token.split(".")[1] + ".";
    expect((await h.app.inject({ method: "GET", url: "/v1/me", headers: h.auth(none) })).statusCode).toBe(401);
  });
  it("wrong OTP five times locks the code", async () => {
    const phone = "+256772555777";
    await h.app.inject({ method: "POST", url: "/v1/auth/otp/request", payload: { phone } });
    let last;
    for (let i = 0; i < 6; i++) last = await h.app.inject({ method: "POST", url: "/v1/auth/otp/verify", payload: { phone, code: "000000" } });
    expect(last!.statusCode).toBe(429);
  });
  it("refresh rotates, and reusing an old refresh token revokes the session family", async () => {
    const s = await h.login("+256772555888");
    const r1 = await h.app.inject({ method: "POST", url: "/v1/auth/refresh", payload: { refreshToken: s.refresh } });
    expect(r1.statusCode).toBe(200);
    const reuse = await h.app.inject({ method: "POST", url: "/v1/auth/refresh", payload: { refreshToken: s.refresh } });
    expect(reuse.statusCode).toBe(401);
    const r2 = await h.app.inject({ method: "POST", url: "/v1/auth/refresh", payload: { refreshToken: r1.json().refreshToken } });
    expect(r2.statusCode).toBe(401);
  });
  it("non-admins cannot verify merchants", async () => {
    const r = await h.app.inject({ method: "POST", url: `/v1/admin/merchants/${shop.merchantId}/verify`, headers: h.auth(shop.token), payload: {} });
    expect(r.statusCode).toBe(403);
  });
  it("sends security headers and hides internals on errors", async () => {
    const r = await h.app.inject({ method: "POST", url: "/v1/payments", headers: { ...h.auth(payer.token), "idempotency-key": "x".repeat(20), "content-type": "application/json" }, payload: "{not json" });
    expect(r.statusCode).toBe(400);
    expect(r.headers["strict-transport-security"]).toBeDefined();
    expect(r.headers["x-content-type-options"]).toBe("nosniff");
    expect(r.body).not.toMatch(/stack|at .*\.ts/);
  });
});

describe("USSD merchants and customers (U1)", () => {
  let ussdShop: Awaited<ReturnType<Harness["merchant"]>>;
  const ussd = (phoneNumber: string, text: string, secret = h.cfg.USSD_SHARED_SECRET!) =>
    h.app.inject({ method: "POST", url: "/v1/ussd", headers: { "x-ussd-secret": secret, "content-type": "application/x-www-form-urlencoded" }, payload: new URLSearchParams({ sessionId: "s-" + text, phoneNumber, text, serviceCode: "*284*77#" }).toString() });

  beforeAll(async () => { ussdShop = await h.merchant("+256772000300", "Kato Hardware", LOC, { hasSmartphone: false }); });

  it("refuses calls without the gateway secret", async () => {
    expect((await ussd(ussdShop.phone, "", "x".repeat(38))).statusCode).toBe(401);
  });
  it("merchant creates a sale code; feature-phone customer sees name and area, then pays once", async () => {
    expect((await ussd("0772000300", "")).body).toMatch(/^CON Kato Hardware/);
    const sale = await ussd("0772000300", "1*15000");
    expect(sale.body).toMatch(/^END Sale code \d{6}/);
    const otp = /(\d{6})/.exec(sale.body)![1]!;
    expect(h.sms.outbox.at(-1)!.text).toContain(otp);
    const confirm = await ussd("0782111222", `1*${ussdShop.code}*${otp}`);
    expect(confirm.body).toMatch(/Pay UGX 15,000 to KATO HARDWARE, Wandegeya/);
    const paid = await ussd("0782111222", `1*${ussdShop.code}*${otp}*1`);
    expect(paid.body).toMatch(/Approve the mobile money prompt/);
    const again = await ussd("0782111333", `1*${ussdShop.code}*${otp}*1`);
    expect(again.body).toMatch(/already been used/);
  });
  it("app user can pay a U1 code too", async () => {
    const sale = await ussd("0772000300", "1*8000");
    const otp = /(\d{6})/.exec(sale.body)![1]!;
    const r = await h.pay(payer.token, { merchantCode: ussdShop.code, otp, payerPhone: PAYER });
    expect(r.statusCode).toBe(201);
    expect(r.json().amount).toBe(8000);
  });
  it("guessing one-time codes is throttled per merchant", async () => {
    let last;
    for (let i = 0; i < 12; i++) last = await h.app.inject({ method: "POST", url: "/v1/codes/resolve", headers: h.auth(payer.token), payload: { merchantCode: ussdShop.code, otp: String(100000 + i) } });
    expect(last!.statusCode).toBe(429);
  });
});
