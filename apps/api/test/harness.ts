/**
 * Integration harness: real PostgreSQL and Redis, the real MarzPay adapter talking to an in-memory
 * MarzPay double (fetch stub), inline jobs, captured SMS. Set TEST_DATABASE_URL / TEST_REDIS_URL to override.
 */
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { Redis } from "ioredis";
import { loadConfig, type Config } from "../src/config.js";
import { createDeps } from "../src/container.js";
import { createPool } from "../src/db/pool.js";
import { migrate } from "../src/db/migrate.js";
import { buildApp } from "../src/app.js";
import { InlineJobs } from "../src/jobs/queue.js";
import { makeHandlers } from "../src/jobs/handlers.js";
import { ConsoleSms, NullPush } from "../src/lib/notify.js";
import { MarzPayProvider } from "../src/providers/marzpay.js";
import { verifyMerchant } from "../src/modules/merchants.js";
import type { Deps } from "../src/deps.js";

export const WEBHOOK_SECRET = "whsec_test_" + randomBytes(16).toString("hex");

export class MarzPayDouble {
  txns = new Map<string, { uuid: string; reference: string; amount: number; status: string; phone: string; kind: "collection" | "disbursement" }>();
  calls: { method: string; path: string; body?: any }[] = [];
  failNext?: { status: number; body: any };
  fetch: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    const path = url.pathname.replace(/^\/api\/v1/, "");
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    this.calls.push({ method: init?.method ?? "GET", path, body });
    if (this.failNext) { const f = this.failNext; this.failNext = undefined; return new Response(JSON.stringify(f.body), { status: f.status }); }
    const auth = String((init?.headers as Record<string, string>)?.Authorization ?? "");
    if (auth !== "Basic " + Buffer.from("key_test:secret_test").toString("base64")) return new Response("{}", { status: 401 });
    const post = (kind: "collection" | "disbursement") => {
      const existing = [...this.txns.values()].find((t) => t.reference === body.reference);
      const t = existing ?? { uuid: randomUUID(), reference: body.reference, amount: body.amount, status: "processing", phone: body.phone_number, kind };
      this.txns.set(t.uuid, t);
      return Response.json({ status: "success", data: { transaction: { uuid: t.uuid, reference: t.reference, status: t.status }, [kind]: { amount: { raw: t.amount, currency: "UGX" }, mode: "sandbox" } } }, { status: 201 });
    };
    if (path === "/collect-money" && init?.method === "POST") return post("collection");
    if (path === "/send-money" && init?.method === "POST") return post("disbursement");
    const m = /^\/(collect-money|send-money)\/(.+)$/.exec(path);
    if (m) {
      const t = this.txns.get(m[2]!);
      if (!t) return new Response("{}", { status: 404 });
      const kind = m[1] === "collect-money" ? "collection" : "disbursement";
      return Response.json({ data: { transaction: { uuid: t.uuid, reference: t.reference, status: t.status }, [kind]: { amount: { raw: t.amount, currency: "UGX" } } } });
    }
    return new Response("{}", { status: 404 });
  };
  byReference(ref: string) { return [...this.txns.values()].find((t) => t.reference === ref)!; }
  collectCalls() { return this.calls.filter((c) => c.path === "/collect-money" && c.method === "POST"); }
}

export function signWebhook(body: string, ts = Math.floor(Date.now() / 1000), secret = WEBHOOK_SECRET) {
  return { "x-marzpay-timestamp": String(ts), "x-marzpay-signature": "v1=" + createHmac("sha256", secret).update(`${ts}.${body}`).digest("hex"), "content-type": "application/json" };
}

export function webhookBody(kind: "collection" | "disbursement", status: "completed" | "failed", t: { uuid: string; reference: string; amount: number }) {
  const tx: Record<string, unknown> = { uuid: t.uuid, reference: t.reference, status, amount: { formatted: String(t.amount), raw: t.amount, currency: "UGX" } };
  if (kind === "disbursement") tx.provider_reference = t.reference;
  return JSON.stringify({ event_type: `${kind}.${status}`, transaction: tx, [kind]: { provider: "mtn", phone_number: "+256772000000", mode: "sandbox" } });
}

export async function makeHarness(opts: { webhookSecret?: string | null } = {}) {
  const secret = opts.webhookSecret === undefined ? WEBHOOK_SECRET : opts.webhookSecret ?? undefined;
  const env = {
    NODE_ENV: "test",
    PUBLIC_BASE_URL: "https://api.test.invalid",
    DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://smqr:smqr_dev_only@localhost:5432/smqr_test",
    REDIS_URL: process.env.TEST_REDIS_URL ?? "redis://localhost:6379/15",
    JWT_SECRET: randomBytes(48).toString("base64"),
    OTP_PEPPER: randomBytes(48).toString("base64"),
    SMQR_SIGNING_KID: "test01",
    SMQR_SIGNING_SEED_HEX: randomBytes(32).toString("hex"),
    PAYMENT_PROVIDER: "marzpay",
    MARZPAY_API_KEY: "key_test", MARZPAY_API_SECRET: "secret_test", ...(secret ? { MARZPAY_WEBHOOK_SECRET: secret } : {}),
    RATE_LIMIT_MULTIPLIER: "100",
    USSD_SHARED_SECRET: "ussd-secret-for-tests-0123456789abcdef",
  } as NodeJS.ProcessEnv;
  const cfg: Config = loadConfig(env);
  const db = createPool(cfg);
  await db.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await db.query("DROP SEQUENCE IF EXISTS merchant_code_seq").catch(() => {});
  await migrate(db);
  const redis = new Redis(cfg.REDIS_URL, { maxRetriesPerRequest: null });
  await redis.flushdb();
  const marz = new MarzPayDouble();
  const jobs = new InlineJobs();
  const sms = new ConsoleSms();
  let clock = Math.floor(Date.now() / 1000);
  const provider = new MarzPayProvider({ baseUrl: cfg.MARZPAY_BASE_URL, apiKey: "key_test", apiSecret: "secret_test", webhookSecret: secret, toleranceSeconds: 300, fetch: marz.fetch });
  const deps: Deps = createDeps(cfg, { db, redis, jobs, sms, push: new NullPush(), provider, now: () => clock });
  jobs.handlers = makeHandlers(deps);
  const app = await buildApp(deps);
  await app.ready();

  const h = {
    cfg, db, redis, app, deps, marz, jobs, sms,
    setClock: (s: number) => { clock = s; },
    advance: (s: number) => { clock += s; },
    async close() { await app.close(); await db.end(); redis.disconnect(); },

    async login(phone: string, displayName?: string): Promise<{ token: string; refresh: string; id: string }> {
      await redis.del(`otp:sends:${phone}`);
      const r1 = await app.inject({ method: "POST", url: "/v1/auth/otp/request", payload: { phone } });
      if (r1.statusCode !== 200) throw new Error(`otp request ${r1.statusCode} ${r1.body}`);
      const msg = [...sms.outbox].reverse().find((m) => m.to === phone)!;
      const code = /(\d{6})/.exec(msg.text)![1];
      const r2 = await app.inject({ method: "POST", url: "/v1/auth/otp/verify", payload: { phone, code, displayName } });
      if (r2.statusCode !== 200) throw new Error(`otp verify ${r2.statusCode} ${r2.body}`);
      const b = r2.json();
      return { token: b.accessToken, refresh: b.refreshToken, id: b.user.id };
    },

    async relogin(phone: string) { return h.login(phone); },

    /** Creates a verified merchant with one till. Returns tokens and ids. */
    async merchant(phone: string, name: string, loc: { lat: number; lon: number; area: string }, opts: { hasSmartphone?: boolean } = {}) {
      const u = await h.login(phone, `${name} owner`);
      const r = await app.inject({ method: "POST", url: "/v1/merchants", headers: { authorization: `Bearer ${u.token}` }, payload: { tradingName: name, payoutPhone: phone, hasSmartphone: opts.hasSmartphone ?? true } });
      if (r.statusCode !== 201) throw new Error(`apply ${r.statusCode} ${r.body}`);
      const admin = (await db.query("INSERT INTO users (phone, role) VALUES ('+256700000001','admin') ON CONFLICT (phone) DO UPDATE SET role='admin' RETURNING id")).rows[0].id;
      const v = await verifyMerchant(deps, admin, r.json().id, { legalName: `${name.toUpperCase()} LTD`, photoUrl: "https://example.org/p.jpg", till: { label: "T1", city: "Kampala", area: loc.area, lat: loc.lat, lon: loc.lon } });
      const again = await h.login(phone); // role changed to merchant: new token
      return { token: again.token, userId: u.id, merchantId: r.json().id as string, code: r.json().code as string, tillId: v.tillId as string, phone };
    },

    auth: (token: string) => ({ authorization: `Bearer ${token}` }),

    async dynamicCode(token: string, tillId: string, amount: number, reference?: string) {
      const r = await app.inject({ method: "POST", url: `/v1/tills/${tillId}/codes/dynamic`, headers: h.auth(token), payload: { amount, reference } });
      if (r.statusCode !== 201) throw new Error(`dynamic ${r.statusCode} ${r.body}`);
      return r.json() as { payload: string; id: string; amount: number; reference: string };
    },

    pay(token: string, body: Record<string, unknown>, key = randomBytes(12).toString("hex")) {
      return app.inject({ method: "POST", url: "/v1/payments", headers: { ...h.auth(token), "idempotency-key": key }, payload: { confirmedShop: true, locationCheck: "match", ...body } });
    },

    async deliver(body: string, headers = signWebhook(body)) {
      return app.inject({ method: "POST", url: "/v1/webhooks/marzpay", headers, payload: body });
    },

    /** Simulates the payer approving on their phone and MarzPay calling back. */
    async complete(paymentId: string, status: "completed" | "failed" = "completed") {
      const t = marz.byReference(paymentId);
      t.status = status;
      return h.deliver(webhookBody("collection", status, t));
    },

    async ledgerBalanced() {
      const r = await db.query("SELECT coalesce(sum(amount),0)::bigint AS s FROM postings");
      return r.rows[0].s === 0;
    },
  };
  return h;
}
export type Harness = Awaited<ReturnType<typeof makeHarness>>;
