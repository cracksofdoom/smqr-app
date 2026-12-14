/**
 * One-time codes for sign-in. Stored in Redis as an HMAC with a server pepper, 5 minute TTL,
 * at most 5 wrong guesses, and at most 3 sends per phone per 15 minutes.
 */
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import type { Redis } from "ioredis";
import { AppError } from "../lib/errors.js";

/** Sign-in codes live this long. */
export const OTP_TTL_SECONDS = 300;

export function sixDigits(): string { return String(randomInt(0, 1_000_000)).padStart(6, "0"); }

export function otpHash(pepper: string, scope: string, code: string): Buffer {
  return createHmac("sha256", Buffer.from(pepper, "base64")).update(`${scope}\0${code}`).digest();
}

export class OtpService {
  constructor(private readonly redis: Redis, private readonly pepper: string) {}

  async issue(phone: string): Promise<string> {
    const sends = await this.redis.incr(`otp:sends:${phone}`);
    if (sends === 1) await this.redis.expire(`otp:sends:${phone}`, 900);
    if (sends > 3) throw new AppError(429, "OTP_RATE_LIMIT", "Too many codes requested. Try again in 15 minutes.");
    const code = sixDigits();
    await this.redis.multi()
      .set(`otp:code:${phone}`, otpHash(this.pepper, `login:${phone}`, code).toString("base64"), "EX", OTP_TTL_SECONDS)
      .del(`otp:tries:${phone}`)
      .exec();
    return code;
  }

  async verify(phone: string, code: string): Promise<boolean> {
    const tries = await this.redis.incr(`otp:tries:${phone}`);
    if (tries === 1) await this.redis.expire(`otp:tries:${phone}`, OTP_TTL_SECONDS);
    if (tries > 5) {
      await this.redis.del(`otp:code:${phone}`);
      throw new AppError(429, "OTP_LOCKED", "Too many wrong codes. Request a new code.");
    }
    const stored = await this.redis.get(`otp:code:${phone}`);
    if (!stored) return false;
    const a = Buffer.from(stored, "base64"), b = otpHash(this.pepper, `login:${phone}`, code);
    const ok = a.length === b.length && timingSafeEqual(a, b);
    if (ok) await this.redis.del(`otp:code:${phone}`, `otp:tries:${phone}`);
    return ok;
  }
}
