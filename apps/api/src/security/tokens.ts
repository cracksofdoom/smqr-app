/** Access tokens (short-lived JWT, HS256) and rotating refresh tokens with reuse detection. */
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import type { Config } from "../config.js";
import type { Db } from "../db/pool.js";
import { withTx } from "../db/pool.js";
import { unauthorized } from "../lib/errors.js";

export interface AccessClaims { sub: string; role: "customer" | "merchant" | "admin" }

const ISS = "smqr-api", AUD = "smqr-app";

export class TokenService {
  private readonly key: Uint8Array;
  constructor(private readonly cfg: Config, private readonly db: Db) {
    this.key = Buffer.from(cfg.JWT_SECRET, "base64");
    if (this.key.length < 32) throw new Error("JWT_SECRET must decode to at least 32 bytes");
  }

  async issueAccess(c: AccessClaims): Promise<string> {
    return new SignJWT({ role: c.role })
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setSubject(c.sub).setIssuer(ISS).setAudience(AUD).setIssuedAt()
      .setExpirationTime(`${this.cfg.ACCESS_TOKEN_TTL_SECONDS}s`)
      .setJti(randomUUID())
      .sign(this.key);
  }

  async verifyAccess(token: string): Promise<AccessClaims> {
    try {
      const { payload } = await jwtVerify(token, this.key, { issuer: ISS, audience: AUD, algorithms: ["HS256"] });
      if (typeof payload.sub !== "string") throw new Error("sub");
      return { sub: payload.sub, role: payload.role as AccessClaims["role"] };
    } catch {
      throw unauthorized("Invalid or expired token");
    }
  }

  async issueRefresh(userId: string, deviceName: string | null, familyId: string = randomUUID()): Promise<string> {
    const token = randomBytes(32).toString("base64url");
    await this.db.query(
      `INSERT INTO refresh_tokens (user_id, family_id, token_hash, device_name, expires_at)
       VALUES ($1,$2,$3,$4, now() + make_interval(days => $5))`,
      [userId, familyId, sha256(token), deviceName, this.cfg.REFRESH_TOKEN_TTL_DAYS],
    );
    return token;
  }

  /** Rotates a refresh token. Presenting a used token revokes the whole family (token theft signal). */
  async rotate(token: string): Promise<{ userId: string; refresh: string }> {
    const out = await withTx(this.db, async (tx) => {
      const r = await tx.query<{ id: string; user_id: string; family_id: string; used_at: Date | null; revoked_at: Date | null; expires_at: Date; device_name: string | null }>(
        "SELECT * FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE", [sha256(token)]);
      const row = r.rows[0];
      if (!row) throw unauthorized("Invalid refresh token");
      if (row.used_at || row.revoked_at) {
        // Commit the revocation, then fail. Throwing here would roll it back.
        await tx.query("UPDATE refresh_tokens SET revoked_at = now() WHERE family_id = $1 AND revoked_at IS NULL", [row.family_id]);
        return null;
      }
      if (row.expires_at < new Date()) throw unauthorized("Refresh token expired");
      await tx.query("UPDATE refresh_tokens SET used_at = now() WHERE id = $1", [row.id]);
      const next = randomBytes(32).toString("base64url");
      await tx.query(
        `INSERT INTO refresh_tokens (user_id, family_id, token_hash, device_name, expires_at)
         VALUES ($1,$2,$3,$4, now() + make_interval(days => $5))`,
        [row.user_id, row.family_id, sha256(next), row.device_name, this.cfg.REFRESH_TOKEN_TTL_DAYS]);
      return { userId: row.user_id, refresh: next };
    });
    if (!out) throw unauthorized("Refresh token reuse detected; please sign in again");
    return out;
  }

  async revokeFamilyOf(token: string): Promise<void> {
    await this.db.query(
      "UPDATE refresh_tokens SET revoked_at = now() WHERE family_id = (SELECT family_id FROM refresh_tokens WHERE token_hash = $1) AND revoked_at IS NULL",
      [sha256(token)]);
  }
}

export const sha256 = (s: string | Buffer): Buffer => createHash("sha256").update(s).digest();
