/**
 * HTTP API. Fastify with helmet headers, Redis-backed rate limits, strict input validation (zod),
 * JSON-only bodies (16 KB cap), raw-body capture for webhook signatures, and errors that never leak internals.
 */
import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { Deps } from "./deps.js";
import { AppError, forbidden, unauthorized } from "./lib/errors.js";
import { parse, phone, ugx } from "./lib/validation.js";
import { OTP_TTL_SECONDS } from "./security/otp.js";
import type { AccessClaims } from "./security/tokens.js";
import { issueDynamic, issueStatic, listCodes, resolvePayload, resolveUssdOtp, revokeCode, updateCode, type Actor } from "./modules/codes.js";
import { customerDetail, listCustomers, listMerchants, listPayments, merchantDetail, merchantSummary, overview, paymentDetail, paymentTotals } from "./modules/portal.js";
import { codeName, stickerDesign } from "./lib/sticker.js";
import { getPayment, initiatePayment, reportNotThisShop, reportPaidGotNothing, reportWrongShop } from "./modules/payments.js";
import { applyAsMerchant, merchantPayments, myMerchant, setMerchantStatus, verifyMerchant } from "./modules/merchants.js";
import { availableBalance, requestPayout } from "./modules/payouts.js";
import { ingestEvent } from "./modules/webhooks.js";
import { handleUssd } from "./modules/ussd.js";

declare module "fastify" {
  interface FastifyRequest { rawBody?: string; user?: AccessClaims }
}

const paymentStatus = z.enum(["initiated", "pending", "succeeded", "failed", "held", "reversed"]);
const idemKey = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/, "Idempotency-Key header: 16-64 chars of A-Z a-z 0-9 _ -");

export async function buildApp(d: Deps) {
  const app = Fastify({
    loggerInstance: d.log,
    trustProxy: d.cfg.TRUST_PROXY,
    bodyLimit: 16 * 1024,
    genReqId: () => crypto.randomUUID(),
  });

  // JSON parser that keeps the raw text (needed to check webhook HMACs byte-for-byte).
  app.removeAllContentTypeParsers();
  app.addContentTypeParser("application/json", { parseAs: "string" }, (req, body, done) => {
    req.rawBody = body as string;
    if (!body) return done(null, {});
    try { done(null, JSON.parse(body as string)); } catch { done(new AppError(400, "BAD_JSON", "Body is not valid JSON"), undefined); }
  });
  app.addContentTypeParser("application/x-www-form-urlencoded", { parseAs: "string" }, (req, body, done) => {
    req.rawBody = body as string;
    done(null, Object.fromEntries(new URLSearchParams(body as string)));
  });

  await app.register(helmet, { contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } }, hsts: { maxAge: 31536000, includeSubDomains: true, preload: true } });
  // Only the admin portal calls from a browser. Tokens travel in the Authorization header, never in cookies,
  // so credentials stay off and an allowed origin still needs a valid admin token.
  if (d.cfg.CORS_ORIGINS.length) {
    await app.register(cors, {
      origin: d.cfg.CORS_ORIGINS, methods: ["GET", "POST", "PATCH"], allowedHeaders: ["Authorization", "Content-Type", "Idempotency-Key"],
      credentials: false, maxAge: 600,
    });
  }
  await app.register(rateLimit, {
    global: true, max: 120 * d.cfg.RATE_LIMIT_MULTIPLIER, timeWindow: "1 minute", redis: d.redis, nameSpace: "rl:",
    keyGenerator: (req) => req.user?.sub ?? req.ip,
  });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof AppError) {
      return reply.status(err.status).send({ error: { code: err.code, message: err.message, detail: err.detail } });
    }
    const e = err as { statusCode?: number; code?: string; message: string };
    if (e.statusCode === 429) return reply.status(429).send({ error: { code: "RATE_LIMITED", message: "Too many requests. Slow down." } });
    if (e.statusCode && e.statusCode >= 400 && e.statusCode < 500) {
      return reply.status(e.statusCode).send({ error: { code: e.code ?? "BAD_REQUEST", message: e.message } });
    }
    req.log.error({ err }, "unhandled error");
    return reply.status(500).send({ error: { code: "INTERNAL", message: "Something went wrong", requestId: req.id } });
  });

  const auth = (roles?: AccessClaims["role"][]) => async (req: FastifyRequest) => {
    const h = req.headers.authorization;
    if (!h?.startsWith("Bearer ")) throw unauthorized();
    req.user = await d.tokens.verifyAccess(h.slice(7));
    if (roles && !roles.includes(req.user.role)) throw forbidden();
  };
  const user = (req: FastifyRequest) => req.user!;
  const strict = (max: number) => ({ config: { rateLimit: { max: max * d.cfg.RATE_LIMIT_MULTIPLIER, timeWindow: "1 minute" } } });

  // ---------- health and keys ----------
  app.get("/healthz", async () => ({ ok: true }));
  app.get("/readyz", async (_req, reply) => {
    try { await d.db.query("SELECT 1"); await d.redis.ping(); return { ok: true }; }
    catch { return reply.status(503).send({ ok: false }); }
  });
  app.get("/.well-known/smqr-keys.json", async (_req, reply) => {
    reply.header("Cache-Control", "public, max-age=3600");
    return d.jwks;
  });

  // ---------- auth ----------
  app.post("/v1/auth/otp/request", strict(5), async (req) => {
    const b = parse(z.object({ phone }), req.body);
    const code = await d.otp.issue(b.phone);
    await d.jobs.enqueue("notify.sms", { to: b.phone, text: `Your SMQR sign-in code is ${code}. It expires in 5 minutes. Never share it.`, expiresAt: d.now() + OTP_TTL_SECONDS });
    return { sent: true };
  });

  app.post("/v1/auth/otp/verify", strict(10), async (req) => {
    const b = parse(z.object({ phone, code: z.string().regex(/^\d{6}$/), deviceName: z.string().max(60).optional(), displayName: z.string().trim().min(1).max(80).optional() }), req.body);
    if (!(await d.otp.verify(b.phone, b.code))) throw unauthorized("Wrong or expired code");
    const u = (await d.db.query<{ id: string; role: AccessClaims["role"]; status: string }>(
      `INSERT INTO users (phone, display_name) VALUES ($1,$2)
       ON CONFLICT (phone) DO UPDATE SET display_name = COALESCE(users.display_name, EXCLUDED.display_name) RETURNING id, role, status`,
      [b.phone, b.displayName ?? null])).rows[0]!;
    if (u.status !== "active") throw forbidden("Account locked");
    return {
      accessToken: await d.tokens.issueAccess({ sub: u.id, role: u.role }),
      refreshToken: await d.tokens.issueRefresh(u.id, b.deviceName ?? null),
      user: { id: u.id, role: u.role },
    };
  });

  app.post("/v1/auth/refresh", strict(30), async (req) => {
    const b = parse(z.object({ refreshToken: z.string().min(20).max(200) }), req.body);
    const r = await d.tokens.rotate(b.refreshToken);
    const u = (await d.db.query<{ role: AccessClaims["role"]; status: string }>("SELECT role, status FROM users WHERE id=$1", [r.userId])).rows[0];
    if (!u || u.status !== "active") throw unauthorized();
    return { accessToken: await d.tokens.issueAccess({ sub: r.userId, role: u.role }), refreshToken: r.refresh };
  });

  app.post("/v1/auth/logout", async (req) => {
    const b = parse(z.object({ refreshToken: z.string().min(20).max(200) }), req.body);
    await d.tokens.revokeFamilyOf(b.refreshToken);
    return { ok: true };
  });

  app.get("/v1/me", { preHandler: auth() }, async (req) => {
    return (await d.db.query("SELECT id, phone, display_name, role FROM users WHERE id=$1", [user(req).sub])).rows[0];
  });

  app.post("/v1/me/push-tokens", { preHandler: auth() }, async (req) => {
    const b = parse(z.object({ token: z.string().regex(/^[A-Za-z0-9_:-]{100,4096}$/, "FCM registration token") }), req.body);
    await d.db.query("INSERT INTO push_tokens (user_id, token) VALUES ($1,$2) ON CONFLICT DO NOTHING", [user(req).sub, b.token]);
    return { ok: true };
  });

  // ---------- customer: resolve and pay ----------
  const payloadField = z.string().min(20).max(512);

  app.post("/v1/codes/resolve", { preHandler: auth(), ...strict(60) }, async (req) => {
    const b = parse(z.union([z.object({ payload: payloadField }), z.object({ merchantCode: z.string().regex(/^MRC\d{6}$/), otp: z.string().regex(/^\d{6}$/) })]), req.body);
    const r = "payload" in b ? await resolvePayload(d, b.payload) : await resolveUssdOtp(d, b.merchantCode, b.otp);
    const { decoded: _omit, ...out } = r as typeof r & { decoded?: unknown };
    return out;
  });

  app.post("/v1/payments", { preHandler: auth(), ...strict(20) }, async (req, reply) => {
    const key = parse(idemKey, req.headers["idempotency-key"]);
    const b = parse(z.object({
      payload: payloadField.optional(),
      merchantCode: z.string().regex(/^MRC\d{6}$/).optional(),
      otp: z.string().regex(/^\d{6}$/).optional(),
      amount: ugx.optional(),
      payerPhone: phone,
      confirmedShop: z.literal(true),
      locationCheck: z.enum(["match", "mismatch", "unchecked"]),
      payerArea5: z.string().regex(/^[0-9b-hjkmnp-z]{5}$/).optional(),
    }).strict().refine((x) => !!x.payload !== !!(x.merchantCode && x.otp), "Send either payload or merchantCode+otp"), req.body);
    const p = await initiatePayment(d, {
      payerUserId: user(req).sub, payerPhone: b.payerPhone, idempotencyKey: key,
      source: b.payload ? { payload: b.payload } : { merchantCode: b.merchantCode!, otp: b.otp! },
      amount: b.amount, confirmedShop: b.confirmedShop, locationCheck: b.locationCheck, payerArea5: b.payerArea5,
    });
    return reply.status(201).send(p);
  });

  app.get("/v1/payments/:id", { preHandler: auth() }, async (req) => {
    const { id } = parse(z.object({ id: z.uuid() }), req.params);
    return getPayment(d, id, user(req).sub);
  });

  app.get("/v1/payments", { preHandler: auth() }, async (req) => {
    const r = await d.db.query(
      `SELECT p.id, p.amount, p.status, p.created_at, m.trading_name AS merchant_name FROM payments p JOIN merchants m ON m.id=p.merchant_id
       WHERE p.payer_user_id=$1 ORDER BY p.created_at DESC LIMIT 50`, [user(req).sub]);
    return r.rows;
  });

  app.post("/v1/payments/:id/report-wrong-shop", { preHandler: auth(), ...strict(10) }, async (req) => {
    const { id } = parse(z.object({ id: z.uuid() }), req.params);
    const b = parse(z.object({ details: z.string().max(500).optional() }), req.body ?? {});
    return reportWrongShop(d, user(req).sub, id, b.details);
  });

  app.post("/v1/reports/not-this-shop", { preHandler: auth(), ...strict(10) }, async (req) => {
    const b = parse(z.object({ payload: payloadField, details: z.string().max(500).optional() }), req.body);
    return reportNotThisShop(d, user(req).sub, b.payload, b.details);
  });

  // ---------- merchant ----------
  app.post("/v1/merchants", { preHandler: auth(), ...strict(5) }, async (req, reply) => {
    const b = parse(z.object({
      tradingName: z.string().trim().min(2).max(25).regex(/^[A-Za-z0-9 &'.,-]+$/, "Use letters, digits and basic punctuation"),
      payoutPhone: phone, alertPhone: phone.optional(), kind: z.enum(["fixed", "mobile"]).default("fixed"),
      registrationNo: z.string().max(40).optional(), hasSmartphone: z.boolean().default(true),
    }).strict(), req.body);
    return reply.status(201).send(await applyAsMerchant(d, user(req).sub, b));
  });

  app.get("/v1/merchants/me", { preHandler: auth(["merchant", "admin"]) }, async (req) => myMerchant(d, user(req).sub));

  app.get("/v1/merchants/me/payments", { preHandler: auth(["merchant", "admin"]) }, async (req) => {
    const q = parse(z.object({ limit: z.coerce.number().int().min(1).max(100).default(50), status: paymentStatus.optional(), before: z.iso.datetime({ offset: true }).optional() }), req.query);
    return merchantPayments(d, user(req).sub, q.limit, { status: q.status, before: q.before });
  });

  app.get("/v1/merchants/me/payments/summary", { preHandler: auth(["merchant"]) }, async (req) => merchantSummary(d, user(req).sub));

  // ---------- QR code management (merchant, own tills) ----------
  const me = (req: FastifyRequest): Actor => ({ userId: user(req).sub, admin: false });
  const codeQuery = z.object({
    kind: z.enum(["static", "dynamic"]).optional(), state: z.enum(["issued", "revoked", "consumed", "expired"]).optional(),
    tillId: z.uuid().optional(), before: z.iso.datetime({ offset: true }).optional(), limit: z.coerce.number().int().min(1).max(100).default(50),
  });
  const codePatch = z.object({ name: codeName.optional(), design: stickerDesign.optional() }).strict()
    .refine((x) => x.name !== undefined || x.design !== undefined, "Send a name or a design");
  const stickerBody = z.object({ name: codeName.optional(), design: stickerDesign.optional() }).strict();

  app.get("/v1/merchants/me/codes", { preHandler: auth(["merchant"]) }, async (req) => {
    const q = parse(codeQuery, req.query);
    return listCodes(d, { ...q, ownerId: user(req).sub });
  });

  app.patch("/v1/merchants/me/codes/:id", { preHandler: auth(["merchant"]), ...strict(30) }, async (req) => {
    const { id } = parse(z.object({ id: z.uuid() }), req.params);
    return updateCode(d, me(req), id, parse(codePatch, req.body));
  });

  app.post("/v1/merchants/me/codes/:id/revoke", { preHandler: auth(["merchant"]), ...strict(10) }, async (req) => {
    const { id } = parse(z.object({ id: z.uuid() }), req.params);
    return revokeCode(d, me(req), id);
  });

  app.get("/v1/merchants/me/balance", { preHandler: auth(["merchant", "admin"]) }, async (req) => {
    const m = await myMerchant(d, user(req).sub);
    return availableBalance(d, m.id);
  });

  app.post("/v1/tills/:tillId/codes/dynamic", { preHandler: auth(["merchant"]), ...strict(60) }, async (req, reply) => {
    const { tillId } = parse(z.object({ tillId: z.uuid() }), req.params);
    const b = parse(z.object({ amount: ugx, reference: z.string().regex(/^[A-Za-z0-9-]{1,25}$/).optional() }).strict(), req.body);
    return reply.status(201).send(await issueDynamic(d, user(req).sub, tillId, b.amount, b.reference));
  });

  app.post("/v1/tills/:tillId/codes/static", { preHandler: auth(["merchant"]), ...strict(5) }, async (req, reply) => {
    const { tillId } = parse(z.object({ tillId: z.uuid() }), req.params);
    const b = parse(stickerBody, req.body ?? {});
    return reply.status(201).send(await issueStatic(d, me(req), tillId, b));
  });

  app.post("/v1/tills/:tillId/report-missing-payment", { preHandler: auth(["merchant"]), ...strict(5) }, async (req) => {
    const { tillId } = parse(z.object({ tillId: z.uuid() }), req.params);
    const b = parse(z.object({ details: z.string().max(500).optional() }), req.body ?? {});
    return reportPaidGotNothing(d, user(req).sub, tillId, b.details);
  });

  app.post("/v1/merchants/me/payouts", { preHandler: auth(["merchant"]), ...strict(5) }, async (req, reply) => {
    const key = parse(idemKey, req.headers["idempotency-key"]);
    const b = parse(z.object({ amount: ugx }).strict(), req.body);
    return reply.status(201).send(await requestPayout(d, user(req).sub, b.amount, key));
  });

  // ---------- admin (KYC) ----------
  app.get("/v1/admin/merchants", { preHandler: auth(["admin"]) }, async (req) => {
    const q = parse(z.object({ status: z.enum(["pending", "active", "suspended", "all"]).default("pending"), q: z.string().max(60).optional(), limit: z.coerce.number().int().min(1).max(200).default(100) }), req.query);
    return listMerchants(d, { status: q.status === "all" ? undefined : q.status, q: q.q, limit: q.limit });
  });

  app.get("/v1/admin/merchants/:id", { preHandler: auth(["admin"]) }, async (req) => {
    const { id } = parse(z.object({ id: z.uuid() }), req.params);
    return merchantDetail(d, id);
  });

  app.post("/v1/admin/merchants/:id/verify", { preHandler: auth(["admin"]) }, async (req) => {
    const { id } = parse(z.object({ id: z.uuid() }), req.params);
    const b = parse(z.object({
      legalName: z.string().trim().min(2).max(120),
      photoUrl: z.url().refine((u) => u.startsWith("https://"), "https only"),
      till: z.object({ label: z.string().regex(/^[A-Za-z0-9-]{1,12}$/), city: z.string().min(2).max(15), area: z.string().max(40).optional(), lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180), mcc: z.string().regex(/^\d{4}$/).optional() }),
    }).strict(), req.body);
    return verifyMerchant(d, user(req).sub, id, b);
  });

  app.post("/v1/admin/merchants/:id/status", { preHandler: auth(["admin"]) }, async (req) => {
    const { id } = parse(z.object({ id: z.uuid() }), req.params);
    const b = parse(z.object({ status: z.enum(["active", "suspended"]) }), req.body);
    await setMerchantStatus(d, user(req).sub, id, b.status);
    return { ok: true };
  });

  // ---------- admin portal ----------
  const admin = (req: FastifyRequest): Actor => ({ userId: user(req).sub, admin: true });
  const paymentQuery = z.object({
    status: paymentStatus.optional(), merchantId: z.uuid().optional(), payerUserId: z.uuid().optional(), q: z.string().trim().max(60).optional(),
    from: z.iso.datetime({ offset: true }).optional(), to: z.iso.datetime({ offset: true }).optional(),
    before: z.iso.datetime({ offset: true }).optional(), limit: z.coerce.number().int().min(1).max(200).default(50),
  });

  app.get("/v1/admin/overview", { preHandler: auth(["admin"]) }, async () => overview(d));

  app.get("/v1/admin/payments", { preHandler: auth(["admin"]) }, async (req) => {
    const q = parse(paymentQuery, req.query);
    const { before: _b, limit: _l, ...filter } = q;
    const [rows, totals] = await Promise.all([listPayments(d, q), q.before ? Promise.resolve(null) : paymentTotals(d, filter)]);
    return { rows, totals };
  });

  app.get("/v1/admin/payments/:id", { preHandler: auth(["admin"]) }, async (req) => {
    const { id } = parse(z.object({ id: z.uuid() }), req.params);
    return paymentDetail(d, id);
  });

  app.get("/v1/admin/customers", { preHandler: auth(["admin"]) }, async (req) => {
    const q = parse(z.object({ q: z.string().trim().max(60).optional(), limit: z.coerce.number().int().min(1).max(200).default(100) }), req.query);
    return listCustomers(d, q);
  });

  app.get("/v1/admin/customers/:id", { preHandler: auth(["admin"]) }, async (req) => {
    const { id } = parse(z.object({ id: z.uuid() }), req.params);
    return customerDetail(d, id);
  });

  app.get("/v1/admin/codes", { preHandler: auth(["admin"]) }, async (req) => {
    const q = parse(codeQuery.extend({ merchantId: z.uuid().optional() }), req.query);
    return listCodes(d, q);
  });

  app.post("/v1/admin/tills/:tillId/codes/static", { preHandler: auth(["admin"]), ...strict(30) }, async (req, reply) => {
    const { tillId } = parse(z.object({ tillId: z.uuid() }), req.params);
    const b = parse(stickerBody, req.body ?? {});
    return reply.status(201).send(await issueStatic(d, admin(req), tillId, b));
  });

  app.patch("/v1/admin/codes/:id", { preHandler: auth(["admin"]), ...strict(60) }, async (req) => {
    const { id } = parse(z.object({ id: z.uuid() }), req.params);
    return updateCode(d, admin(req), id, parse(codePatch, req.body));
  });

  app.post("/v1/admin/codes/:id/revoke", { preHandler: auth(["admin"]), ...strict(30) }, async (req) => {
    const { id } = parse(z.object({ id: z.uuid() }), req.params);
    return revokeCode(d, admin(req), id);
  });

  app.get("/v1/admin/reports", { preHandler: auth(["admin"]) }, async () => {
    return (await d.db.query("SELECT * FROM fraud_reports WHERE status='open' ORDER BY created_at DESC LIMIT 200")).rows;
  });

  // ---------- provider webhooks ----------
  app.post("/v1/webhooks/:provider", { config: { rateLimit: { max: 600, timeWindow: "1 minute" } } }, async (req, reply) => {
    const { provider } = req.params as { provider: string };
    if (provider !== d.provider.name) return reply.status(404).send();
    const ok = d.provider.verifyWebhook({ headers: req.headers, rawBody: req.rawBody ?? "", nowSeconds: d.now() });
    if (!ok) {
      req.log.warn({ provider }, "webhook signature rejected"); // T11
      return reply.status(401).send({ error: { code: "BAD_SIGNATURE", message: "Signature check failed" } });
    }
    const ev = d.provider.parseWebhook(req.body);
    if (!ev) return reply.status(202).send({ status: "ignored" });
    const r = await ingestEvent(d, ev, req.body);
    return reply.status(200).send({ status: r });
  });

  // ---------- USSD gateway ----------
  app.post("/v1/ussd", { config: { rateLimit: { max: 600, timeWindow: "1 minute" } } }, async (req, reply) => {
    const secret = d.cfg.USSD_SHARED_SECRET;
    const got = String(req.headers["x-ussd-secret"] ?? "");
    if (!secret || got.length !== secret.length || !timingSafeEqual(Buffer.from(got), Buffer.from(secret))) return reply.status(401).send("END Unauthorized");
    const b = parse(z.object({ sessionId: z.string().min(1).max(100), phoneNumber: z.string().max(20), text: z.string().max(200).default("") }).loose(), req.body);
    reply.type("text/plain");
    return handleUssd(d, b);
  });

  return app;
}
