import pg from "pg";
import type { Config } from "../config.js";

// BIGINT (int8) as JS number. Safe: amounts are capped far below 2^53.
pg.types.setTypeParser(20, (v) => Number(v));

export type Db = pg.Pool;
export type Tx = pg.PoolClient;

export function createPool(cfg: Pick<Config, "DATABASE_URL" | "DATABASE_SSL">): Db {
  return new pg.Pool({
    connectionString: cfg.DATABASE_URL,
    ssl: cfg.DATABASE_SSL ? { rejectUnauthorized: true } : undefined,
    max: 20,
    idleTimeoutMillis: 30_000,
    statement_timeout: 10_000,
  });
}

/** Runs fn in a transaction. Retries on serialization failure or deadlock. */
export async function withTx<T>(db: Db, fn: (tx: Tx) => Promise<T>, isolation: "READ COMMITTED" | "SERIALIZABLE" = "READ COMMITTED"): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const tx = await db.connect();
    try {
      await tx.query(`BEGIN ISOLATION LEVEL ${isolation}`);
      const out = await fn(tx);
      await tx.query("COMMIT");
      return out;
    } catch (e) {
      await tx.query("ROLLBACK").catch(() => {});
      const code = (e as { code?: string }).code;
      if ((code === "40001" || code === "40P01") && attempt < 3) continue;
      throw e;
    } finally {
      tx.release();
    }
  }
}
