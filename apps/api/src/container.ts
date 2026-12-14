/** Wires real dependencies from configuration. */
import { Redis } from "ioredis";
import pino from "pino";
import type { Config } from "./config.js";
import { createPool } from "./db/pool.js";
import type { Deps } from "./deps.js";
import { BullJobs, type Jobs } from "./jobs/queue.js";
import { AfricasTalkingSms, ConsoleSms, EgoSms, FcmPush, NullPush, type SmsSender } from "./lib/notify.js";
import { FakeProvider } from "./providers/fake.js";
import { MarzPayProvider } from "./providers/marzpay.js";
import type { PaymentProvider } from "./providers/types.js";
import { OtpService } from "./security/otp.js";
import { createSigner, publicKeySet } from "./security/signer.js";
import { TokenService } from "./security/tokens.js";

export function createLogger(cfg: Config) {
  return pino({
    level: cfg.NODE_ENV === "test" ? "silent" : "info",
    redact: { paths: ["req.headers.authorization", "req.headers['x-marzpay-signature']", "req.headers['x-ussd-secret']", "*.otp", "*.code", "*.refreshToken", "*.accessToken"], censor: "[redacted]" },
  });
}

export function createSms(cfg: Config, log: ReturnType<typeof createLogger>): SmsSender {
  switch (cfg.SMS_PROVIDER) {
    case "egosms":
      return new EgoSms({ url: cfg.EGOSMS_URL, username: cfg.SMS_USERNAME!, password: cfg.SMS_PASSWORD!, senderId: cfg.SMS_SENDER_ID });
    case "africastalking":
      return new AfricasTalkingSms(cfg.AT_USERNAME!, cfg.AT_API_KEY!, cfg.AT_SENDER_ID);
    default:
      return new ConsoleSms(log);
  }
}

export function createDeps(cfg: Config, overrides: Partial<Deps> = {}): Deps {
  const log = overrides.log ?? createLogger(cfg);
  const db = overrides.db ?? createPool(cfg);
  const redis = overrides.redis ?? new Redis(cfg.REDIS_URL, { maxRetriesPerRequest: null });
  const signer = overrides.signer ?? createSigner(cfg);
  const { jwks, ring } = publicKeySet(cfg, signer);
  const jobs: Jobs = overrides.jobs ?? new BullJobs(redis);
  const sms = overrides.sms ?? createSms(cfg, log);
  const deps: Deps = {
    cfg, db, redis, log, signer, keyRing: ring, jwks, jobs, sms,
    push: overrides.push ?? (cfg.FCM_SERVICE_ACCOUNT_JSON ? new FcmPush(cfg.FCM_SERVICE_ACCOUNT_JSON) : new NullPush()),
    provider: overrides.provider ?? (undefined as unknown as PaymentProvider),
    tokens: overrides.tokens ?? new TokenService(cfg, db),
    otp: overrides.otp ?? new OtpService(redis, cfg.OTP_PEPPER),
    now: overrides.now ?? (() => Math.floor(Date.now() / 1000)),
  };
  if (!overrides.provider) {
    deps.provider = cfg.PAYMENT_PROVIDER === "marzpay"
      ? new MarzPayProvider({ baseUrl: cfg.MARZPAY_BASE_URL, apiKey: cfg.MARZPAY_API_KEY!, apiSecret: cfg.MARZPAY_API_SECRET!, webhookSecret: cfg.MARZPAY_WEBHOOK_SECRET || undefined, toleranceSeconds: cfg.WEBHOOK_TOLERANCE_SECONDS })
      // Dev only: the fake provider "delivers" its callbacks straight into the ingest path.
      : new FakeProvider((ev) => { void import("./modules/webhooks.js").then((w) => w.ingestEvent(deps, ev, ev)); });
  }
  if (cfg.PAYMENT_PROVIDER === "marzpay" && !cfg.MARZPAY_WEBHOOK_SECRET) {
    log.warn("MARZPAY_WEBHOOK_SECRET not set: webhook signatures are not checked. Payments are still confirmed with the MarzPay API before crediting. Turn on webhook signing in the MarzPay dashboard when you can.");
  }
  return deps;
}
