import { buildApp } from "./app.js";
import { loadConfig } from "./config.js";
import { createDeps } from "./container.js";
import { migrate } from "./db/migrate.js";
import { startWorker } from "./worker-runtime.js";

const cfg = loadConfig();
const deps = createDeps(cfg);
if (process.env.MIGRATE_ON_START === "true") await migrate(deps.db, (m) => deps.log.info(m));
// The fake provider keeps its state in this process, so its jobs must run here too.
const worker = cfg.PAYMENT_PROVIDER === "fake" ? startWorker(deps) : null;
const app = await buildApp(deps);
await app.listen({ port: cfg.PORT, host: cfg.HOST });

for (const sig of ["SIGTERM", "SIGINT"] as const) {
  process.once(sig, async () => {
    deps.log.info({ sig }, "shutting down");
    await app.close();
    await worker?.close();
    await deps.jobs.close();
    await deps.db.end();
    deps.redis.disconnect();
    process.exit(0);
  });
}
