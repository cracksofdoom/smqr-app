/** Background worker: webhook processing, merchant alerts, payouts, reconciliation. Run one or more. */
import { loadConfig } from "./config.js";
import { createDeps } from "./container.js";
import { startWorker } from "./worker-runtime.js";

const cfg = loadConfig();
if (cfg.PAYMENT_PROVIDER === "fake") throw new Error("With PAYMENT_PROVIDER=fake the API runs its own in-process worker; do not start this one");
const deps = createDeps(cfg);
const worker = startWorker(deps);
deps.log.info("worker started");
for (const sig of ["SIGTERM", "SIGINT"] as const) {
  process.once(sig, async () => { await worker.close(); await deps.jobs.close(); await deps.db.end(); deps.redis.disconnect(); process.exit(0); });
}
