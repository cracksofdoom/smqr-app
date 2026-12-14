/**
 * Configuration comes only from environment variables (12-factor). Nothing secret has a default.
 * The process refuses to start in production with development-only settings.
 */
import { z } from "zod";

const bool = z.enum(["true", "false"]).transform((v) => v === "true");

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  HOST: z.string().default("0.0.0.0"),
  /** Public HTTPS origin of this API, used for provider callback URLs. */
  PUBLIC_BASE_URL: z.url(),
  TRUST_PROXY: bool.default(false),
  /**
   * Browser origins allowed to call the API, comma separated, for the admin portal on the website
   * (for example https://smqr.example.org,http://localhost:5173). Empty means no cross-origin access.
   */
  CORS_ORIGINS: z.string().default("").transform((v, ctx) => {
    const list = v.split(",").map((x) => x.trim()).filter(Boolean);
    for (const o of list) {
      try { if (new URL(o).origin !== o) throw new Error(); }
      catch { ctx.addIssue({ code: "custom", message: `"${o}" is not an origin like https://example.org` }); return z.NEVER; }
    }
    return list;
  }),

  DATABASE_URL: z.string().min(1),
  DATABASE_SSL: bool.default(false),
  REDIS_URL: z.string().min(1),

  /** HS256 key for access tokens, at least 32 random bytes as base64. */
  JWT_SECRET: z.string().min(43),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
  /** Pepper for OTP hashes, at least 32 random bytes as base64. */
  OTP_PEPPER: z.string().min(43),

  /** SMQR signing. "env" reads a raw Ed25519 seed (dev only). "kms" is the production path. */
  SMQR_SIGNER: z.enum(["env", "kms"]).default("env"),
  SMQR_SIGNING_KID: z.string().regex(/^[A-Za-z0-9_-]{1,16}$/),
  SMQR_SIGNING_SEED_HEX: z.string().regex(/^[0-9a-f]{64}$/).optional(),
  /** Extra retired public keys still accepted, JSON array of {kid, x} (base64url). */
  SMQR_EXTRA_PUBLIC_KEYS: z.string().default("[]"),
  SMQR_GUI: z.string().default("ug.qpay"),
  DYNAMIC_CODE_TTL_SECONDS: z.coerce.number().int().min(30).max(900).default(120),
  STATIC_CODE_TTL_DAYS: z.coerce.number().int().min(1).max(730).default(365),
  USSD_OTP_TTL_SECONDS: z.coerce.number().int().min(60).max(900).default(300),

  PAYMENT_PROVIDER: z.enum(["marzpay", "fake"]).default("fake"),
  MARZPAY_BASE_URL: z.url().default("https://wallet.wearemarz.com/api/v1"),
  MARZPAY_API_KEY: z.string().optional(),
  MARZPAY_API_SECRET: z.string().optional(),
  MARZPAY_WEBHOOK_SECRET: z.string().optional(),
  WEBHOOK_TOLERANCE_SECONDS: z.coerce.number().int().min(30).max(900).default(300),

  /** console = print to the log (dev). egosms = real SMS through EgoSMS. africastalking = alternative gateway. */
  SMS_PROVIDER: z.enum(["console", "egosms", "africastalking"]).default("console"),
  EGOSMS_URL: z.url().default("https://www.egosms.co/api/v1/json/"),
  SMS_USERNAME: z.string().optional(),
  SMS_PASSWORD: z.string().optional(),
  /** EgoSMS sender ID, at most 11 characters, approved on your EgoSMS account. */
  SMS_SENDER_ID: z.string().max(11).default("SMQR"),
  AT_USERNAME: z.string().optional(),
  AT_API_KEY: z.string().optional(),
  AT_SENDER_ID: z.string().optional(),
  /** Firebase service account JSON for push alerts. Without it push is off and SMS still goes out. */
  FCM_SERVICE_ACCOUNT_JSON: z.string().optional(),
  /** Shared secret the USSD gateway sends in X-USSD-Secret. */
  USSD_SHARED_SECRET: z.string().min(32).optional(),

  /** Limits, whole UGX. Values marked GUESS in docs/DECISIONS.md. */
  MIN_PAYMENT_UGX: z.coerce.number().int().default(500),
  MAX_PAYMENT_UGX: z.coerce.number().int().default(5_000_000),
  STATIC_TIER_CAP_UGX: z.coerce.number().int().default(200_000),
  /** Multiplies every rate limit. Tests raise it; keep 1 in production. */
  RATE_LIMIT_MULTIPLIER: z.coerce.number().int().min(1).max(1000).default(1),
  FEE_BPS: z.coerce.number().int().min(0).max(1000).default(0),
  NEW_MERCHANT_DAYS: z.coerce.number().int().default(30),
  NEW_MERCHANT_HOLD_HOURS: z.coerce.number().int().default(24),
  WRONG_SHOP_WINDOW_MINUTES: z.coerce.number().int().default(30),
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("\n  ");
    throw new Error(`Invalid configuration:\n  ${fields}`);
  }
  const c = parsed.data;
  if (c.SMQR_SIGNER === "env" && !c.SMQR_SIGNING_SEED_HEX) throw new Error("SMQR_SIGNING_SEED_HEX is required when SMQR_SIGNER=env");
  if (c.PAYMENT_PROVIDER === "marzpay" && (!c.MARZPAY_API_KEY || !c.MARZPAY_API_SECRET)) {
    throw new Error("MARZPAY_API_KEY and MARZPAY_API_SECRET are required when PAYMENT_PROVIDER=marzpay");
  }
  if (c.SMS_PROVIDER === "egosms" && (!c.SMS_USERNAME || !c.SMS_PASSWORD)) {
    throw new Error("SMS_USERNAME and SMS_PASSWORD are required when SMS_PROVIDER=egosms");
  }
  if (c.SMS_PROVIDER === "africastalking" && (!c.AT_USERNAME || !c.AT_API_KEY)) {
    throw new Error("AT_USERNAME and AT_API_KEY are required when SMS_PROVIDER=africastalking");
  }
  // MARZPAY_WEBHOOK_SECRET is optional. Without it, webhooks are treated as unauthenticated hints and every
  // payment is still confirmed by reading its status from the MarzPay API before any money is credited.
  if (c.NODE_ENV === "production") {
    const problems: string[] = [];
    if (c.PAYMENT_PROVIDER === "fake") problems.push("PAYMENT_PROVIDER=fake");
    if (c.SMS_PROVIDER === "console") problems.push("SMS_PROVIDER=console");
    if (c.SMQR_SIGNER === "env" && process.env.SMQR_ALLOW_SOFTWARE_KEY !== "true") problems.push("SMQR_SIGNER=env (keys must live in a KMS/HSM)");
    if (!c.PUBLIC_BASE_URL.startsWith("https://")) problems.push("PUBLIC_BASE_URL must be https");
    if (c.CORS_ORIGINS.some((o) => !o.startsWith("https://"))) problems.push("CORS_ORIGINS must all be https");
    if (problems.length) throw new Error(`Refusing to start in production with: ${problems.join(", ")}`);
  }
  return c;
}
