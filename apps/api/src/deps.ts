import type { Redis } from "ioredis";
import type { Logger } from "pino";
import type { Ed25519Jwk, KeyRing } from "@smqr/core";
import type { Config } from "./config.js";
import type { Db } from "./db/pool.js";
import type { Jobs } from "./jobs/queue.js";
import type { PushSender, SmsSender } from "./lib/notify.js";
import type { PaymentProvider } from "./providers/types.js";
import type { SmqrSigner } from "./security/signer.js";
import type { OtpService } from "./security/otp.js";
import type { TokenService } from "./security/tokens.js";

export interface Deps {
  cfg: Config;
  db: Db;
  redis: Redis;
  log: Logger;
  signer: SmqrSigner;
  keyRing: KeyRing;
  jwks: { keys: Ed25519Jwk[] };
  provider: PaymentProvider;
  sms: SmsSender;
  push: PushSender;
  jobs: Jobs;
  tokens: TokenService;
  otp: OtpService;
  /** Unix seconds. Injected so tests can move time. */
  now: () => number;
}
