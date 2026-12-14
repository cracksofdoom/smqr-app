/** QR code management (stickers, designs, withdrawal) and the admin portal read models. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeHarness, webhookBody, type Harness } from "./harness.js";

let h: Harness;
let shop: Awaited<ReturnType<Harness["merchant"]>>;
let other: Awaited<ReturnType<Harness["merchant"]>>;
let admin: { token: string; id: string };
let payer: { token: string; id: string };
const PAYER = "+256772555301";
const LOC = { lat: 0.3337, lon: 32.5717, area: "Wandegeya" };
const DESIGN = { template: "poster", color: "blue", headline: "Pay Mama Rose here", showTill: false, size: "large" };

beforeAll(async () => {
  h = await makeHarness();
  shop = await h.merchant("+256772000301", "Mama Rose Chapati", LOC);
  other = await h.merchant("+256772000302", "Boda Fuel Point", LOC);
  await h.db.query("UPDATE users SET role='admin' WHERE phone='+256700000001'");
  admin = await h.login("+256700000001");
  payer = await h.login(PAYER, "Amina");
});
afterAll(async () => { await h?.close(); });

async function settledPayment(amount: number) {
  const code = await h.dynamicCode(shop.token, shop.tillId, amount);
  const r = await h.pay(payer.token, { payload: code.payload, payerPhone: PAYER });
  expect(r.statusCode).toBe(201);
  const t = h.marz.byReference(r.json().id);
  t.status = "completed";
  await h.deliver(webhookBody("collection", "completed", t));
  return r.json().id as string;
}

describe("stickers issued by the merchant", () => {
  it("issues a sticker with a design and lists it with its payload", async () => {
    const r = await h.app.inject({ method: "POST", url: `/v1/tills/${shop.tillId}/codes/static`, headers: h.auth(shop.token), payload: { name: "Counter", design: DESIGN } });
    expect(r.statusCode).toBe(201);
    expect(r.json().design).toEqual(DESIGN);
    const list = (await h.app.inject({ method: "GET", url: "/v1/merchants/me/codes?kind=static", headers: h.auth(shop.token) })).json();
    expect(list[0]).toMatchObject({ name: "Counter", state: "issued", design: DESIGN, till: { label: "T1" } });
    expect(list[0].payload).toBe(r.json().payload);
  });

  it("fills in the default design and keeps the safety line out of the merchant's hands", async () => {
    const r = await h.app.inject({ method: "POST", url: `/v1/tills/${shop.tillId}/codes/static`, headers: h.auth(shop.token) });
    expect(r.statusCode).toBe(201);
    expect(r.json().design).toEqual({ template: "card", color: "green", headline: "Scan to pay", showTill: true, size: "medium" });
    const bad = await h.app.inject({ method: "POST", url: `/v1/tills/${shop.tillId}/codes/static`, headers: h.auth(shop.token), payload: { design: { ...DESIGN, footer: "Pay 0772 000 000" } } });
    expect(bad.statusCode).toBe(400);
  });

  it.each([
    [{ color: "#ff0000" }], [{ headline: "<script>" }], [{ headline: "x".repeat(29) }], [{ template: "neon" }], [{ size: "huge" }],
  ])("refuses design %j", async (patch) => {
    const r = await h.app.inject({ method: "POST", url: `/v1/tills/${shop.tillId}/codes/static`, headers: h.auth(shop.token), payload: { design: { ...DESIGN, ...patch } } });
    expect(r.statusCode).toBe(400);
  });

  it("a new sticker withdraws the old one, which then refuses to resolve", async () => {
    const first = (await h.app.inject({ method: "POST", url: `/v1/tills/${shop.tillId}/codes/static`, headers: h.auth(shop.token) })).json();
    await h.app.inject({ method: "POST", url: `/v1/tills/${shop.tillId}/codes/static`, headers: h.auth(shop.token) });
    const codes = (await h.app.inject({ method: "GET", url: "/v1/merchants/me/codes?kind=static", headers: h.auth(shop.token) })).json();
    expect(codes.filter((c: { state: string }) => c.state === "issued")).toHaveLength(1);
    const old = codes.find((c: { id: string }) => c.id === first.id);
    expect(old).toMatchObject({ state: "revoked", payload: null });
    const res = await h.app.inject({ method: "POST", url: "/v1/codes/resolve", headers: h.auth(payer.token), payload: { payload: first.payload } });
    expect(res.json().error.code).toBe("REJECT_REVOKED");
  });

  it("changing the design keeps the same signed code", async () => {
    const live = (await h.app.inject({ method: "GET", url: "/v1/merchants/me/codes?kind=static&state=issued", headers: h.auth(shop.token) })).json()[0];
    const r = await h.app.inject({ method: "PATCH", url: `/v1/merchants/me/codes/${live.id}`, headers: h.auth(shop.token), payload: { name: "Front window", design: DESIGN } });
    expect(r.statusCode).toBe(200);
    const after = (await h.app.inject({ method: "GET", url: "/v1/merchants/me/codes?kind=static&state=issued", headers: h.auth(shop.token) })).json()[0];
    expect(after).toMatchObject({ id: live.id, payload: live.payload, name: "Front window", design: DESIGN });
  });

  it("withdraws a sticker; a merchant cannot touch another merchant's codes", async () => {
    const live = (await h.app.inject({ method: "GET", url: "/v1/merchants/me/codes?kind=static&state=issued", headers: h.auth(shop.token) })).json()[0];
    const theirs = await h.app.inject({ method: "POST", url: `/v1/merchants/me/codes/${live.id}/revoke`, headers: h.auth(other.token) });
    expect(theirs.statusCode).toBe(404);
    const rename = await h.app.inject({ method: "PATCH", url: `/v1/merchants/me/codes/${live.id}`, headers: h.auth(other.token), payload: { name: "Mine now" } });
    expect(rename.statusCode).toBe(404);
    const mine = await h.app.inject({ method: "POST", url: `/v1/merchants/me/codes/${live.id}/revoke`, headers: h.auth(shop.token) });
    expect(mine.statusCode).toBe(200);
    const again = await h.app.inject({ method: "POST", url: `/v1/merchants/me/codes/${live.id}/revoke`, headers: h.auth(shop.token) });
    expect(again.statusCode).toBe(409);
    const audit = await h.db.query("SELECT action FROM audit_log WHERE subject = $1 ORDER BY id", [live.id]);
    expect(audit.rows.map((x) => x.action)).toEqual(expect.arrayContaining(["code.issue_static", "code.update", "code.revoke"]));
  });

  it("dynamic codes have no sticker design", async () => {
    const c = await h.dynamicCode(shop.token, shop.tillId, 2000);
    const r = await h.app.inject({ method: "PATCH", url: `/v1/merchants/me/codes/${c.id}`, headers: h.auth(shop.token), payload: { design: DESIGN } });
    expect(r.statusCode).toBe(422);
  });
});

describe("admin portal", () => {
  it("is for admins only", async () => {
    for (const url of ["/v1/admin/overview", "/v1/admin/payments", "/v1/admin/customers", "/v1/admin/codes", `/v1/admin/merchants/${shop.merchantId}`]) {
      expect((await h.app.inject({ method: "GET", url, headers: h.auth(shop.token) })).statusCode).toBe(403);
      expect((await h.app.inject({ method: "GET", url, headers: h.auth(payer.token) })).statusCode).toBe(403);
      expect((await h.app.inject({ method: "GET", url })).statusCode).toBe(401);
    }
    const issue = await h.app.inject({ method: "POST", url: `/v1/admin/tills/${shop.tillId}/codes/static`, headers: h.auth(shop.token), payload: {} });
    expect(issue.statusCode).toBe(403);
  });

  it("issues, redesigns and withdraws a sticker for any merchant", async () => {
    const r = await h.app.inject({ method: "POST", url: `/v1/admin/tills/${other.tillId}/codes/static`, headers: h.auth(admin.token), payload: { name: "Pump 2", design: DESIGN } });
    expect(r.statusCode).toBe(201);
    const codes = (await h.app.inject({ method: "GET", url: `/v1/admin/codes?merchantId=${other.merchantId}&state=issued`, headers: h.auth(admin.token) })).json();
    expect(codes).toHaveLength(1);
    expect(codes[0]).toMatchObject({ id: r.json().id, merchant: { id: other.merchantId }, name: "Pump 2" });
    const p = await h.app.inject({ method: "PATCH", url: `/v1/admin/codes/${r.json().id}`, headers: h.auth(admin.token), payload: { design: { ...DESIGN, color: "red" } } });
    expect(p.json().design.color).toBe("red");
    const x = await h.app.inject({ method: "POST", url: `/v1/admin/codes/${r.json().id}/revoke`, headers: h.auth(admin.token) });
    expect(x.statusCode).toBe(200);
    const row = (await h.db.query("SELECT state, revoked_by, issued_by FROM payment_codes WHERE id=$1", [r.json().id])).rows[0];
    expect(row).toMatchObject({ state: "revoked", revoked_by: admin.id, issued_by: admin.id });
  });

  it("an admin cannot issue for a suspended merchant", async () => {
    const m = await h.merchant("+256772000303", "Closed Shop", LOC);
    await h.app.inject({ method: "POST", url: `/v1/admin/merchants/${m.merchantId}/status`, headers: h.auth(admin.token), payload: { status: "suspended" } });
    const r = await h.app.inject({ method: "POST", url: `/v1/admin/tills/${m.tillId}/codes/static`, headers: h.auth(admin.token), payload: {} });
    expect(r.statusCode).toBe(409);
  });

  it("lists payments made by customers and received by merchants, with filters and totals", async () => {
    const id1 = await settledPayment(15000);
    await settledPayment(4500);
    const all = (await h.app.inject({ method: "GET", url: "/v1/admin/payments", headers: h.auth(admin.token) })).json();
    expect(all.rows.length).toBeGreaterThanOrEqual(2);
    expect(all.rows[0]).toMatchObject({ payer: { phone: PAYER, name: "Amina" }, merchant: { name: "Mama Rose Chapati" }, till: { label: "T1" } });

    const byMerchant = (await h.app.inject({ method: "GET", url: `/v1/admin/payments?merchantId=${shop.merchantId}&status=succeeded`, headers: h.auth(admin.token) })).json();
    expect(byMerchant.totals.settled).toBe(19500);
    expect(byMerchant.rows.every((r: { merchant: { id: string } }) => r.merchant.id === shop.merchantId)).toBe(true);

    const byPhone = (await h.app.inject({ method: "GET", url: "/v1/admin/payments?q=0772555301", headers: h.auth(admin.token) })).json();
    expect(byPhone.totals.count).toBe(2);
    const byPayer = (await h.app.inject({ method: "GET", url: `/v1/admin/payments?payerUserId=${payer.id}`, headers: h.auth(admin.token) })).json();
    expect(byPayer.totals.count).toBe(2);

    const page1 = (await h.app.inject({ method: "GET", url: "/v1/admin/payments?limit=1", headers: h.auth(admin.token) })).json();
    const page2 = (await h.app.inject({ method: "GET", url: `/v1/admin/payments?limit=1&before=${encodeURIComponent(page1.rows[0].createdAt)}`, headers: h.auth(admin.token) })).json();
    expect(page2.rows[0].id).not.toBe(page1.rows[0].id);

    const detail = (await h.app.inject({ method: "GET", url: `/v1/admin/payments/${id1}`, headers: h.auth(admin.token) })).json();
    expect(detail).toMatchObject({ id: id1, amount: 15000, status: "succeeded", reports: [] });
  });

  it("search input cannot break out of the query", async () => {
    const r = await h.app.inject({ method: "GET", url: `/v1/admin/payments?q=${encodeURIComponent("'; DROP TABLE payments; --")}`, headers: h.auth(admin.token) });
    expect(r.statusCode).toBe(200);
    expect(r.json().rows).toEqual([]);
    expect((await h.db.query("SELECT count(*)::int AS n FROM payments")).rows[0].n).toBeGreaterThan(0);
  });

  it("overview, merchants, merchant detail and customers add up", async () => {
    const o = (await h.app.inject({ method: "GET", url: "/v1/admin/overview", headers: h.auth(admin.token) })).json();
    expect(o.today.total).toBeGreaterThanOrEqual(19500);
    expect(o.series).toHaveLength(14);
    expect(o.series.at(-1).total).toBe(o.today.total);

    const ms = (await h.app.inject({ method: "GET", url: "/v1/admin/merchants?status=all&q=mama", headers: h.auth(admin.token) })).json();
    expect(ms).toHaveLength(1);
    expect(ms[0]).toMatchObject({ name: "Mama Rose Chapati", received: { count: 2, total: 19500 } });

    const md = (await h.app.inject({ method: "GET", url: `/v1/admin/merchants/${shop.merchantId}`, headers: h.auth(admin.token) })).json();
    expect(md).toMatchObject({ code: shop.code, totals: { settled: 19500 }, tills: [{ label: "T1" }] });

    const cs = (await h.app.inject({ method: "GET", url: "/v1/admin/customers?q=772555301", headers: h.auth(admin.token) })).json();
    expect(cs[0]).toMatchObject({ id: payer.id, payments: 2, paid: 19500 });
    const cd = (await h.app.inject({ method: "GET", url: `/v1/admin/customers/${payer.id}`, headers: h.auth(admin.token) })).json();
    expect(cd.totals).toEqual({ count: 2, settled: 19500 });
  });

  it("merchant sees what they received, filtered, with a summary", async () => {
    const s = (await h.app.inject({ method: "GET", url: "/v1/merchants/me/payments/summary", headers: h.auth(shop.token) })).json();
    expect(s.today).toEqual({ count: 2, total: 19500 });
    const ok = (await h.app.inject({ method: "GET", url: "/v1/merchants/me/payments?status=succeeded", headers: h.auth(shop.token) })).json();
    expect(ok).toHaveLength(2);
    expect(ok[0].payer_phone).toMatch(/^\+256x{5}\d{3}$/);
    const none = (await h.app.inject({ method: "GET", url: "/v1/merchants/me/payments?status=failed", headers: h.auth(shop.token) })).json();
    expect(none).toEqual([]);
  });
});

describe("CORS for the admin portal", () => {
  it("is off unless origins are configured", async () => {
    const r = await h.app.inject({ method: "OPTIONS", url: "/v1/admin/overview", headers: { origin: "https://evil.example", "access-control-request-method": "GET" } });
    expect(r.headers["access-control-allow-origin"]).toBeUndefined();
  });
});
