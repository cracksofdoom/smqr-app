import { Worker } from "bullmq";
import { Redis } from "ioredis";
import type { Deps } from "./deps.js";
import { makeHandlers } from "./jobs/handlers.js";
import { QUEUE, type JobName } from "./jobs/queue.js";

export function startWorker(deps: Deps, concurrency = 10): Worker {
  const handlers = makeHandlers(deps);
  const worker = new Worker(QUEUE, async (job) => {
    const h = handlers[job.name as JobName] as ((data: unknown) => Promise<void>) | undefined;
    if (!h) throw new Error(`no handler for ${job.name}`);
    await h(job.data);
  }, { connection: new Redis(deps.cfg.REDIS_URL, { maxRetriesPerRequest: null }), concurrency });
  worker.on("failed", (job, err) => deps.log.warn({ job: job?.name, id: job?.id, attempts: job?.attemptsMade, err: err.message }, "job failed"));
  return worker;
}
