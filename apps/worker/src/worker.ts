import { availableParallelism, hostname } from "node:os";
import { RUN_QUEUE } from "@shellby/core/queue";
import { runJobSchema } from "@shellby/core/schemas";
import type { RunResult } from "@shellby/core/types";
import { UnrecoverableError, Worker } from "bullmq";
import { pino } from "pino";
import { deleteLeftovers } from "./cleanup.ts";
import { containerRunner, type RunContainer } from "./container.ts";
import { executeJob } from "./execute.ts";

const log = pino();

/**
 * Takes runs from the queue. Whatever the candidate's code does is a normal result. Only
 * Shellby's own errors throw, because the queue retries what throws.
 */
export async function startWorker(
  options: { redisUrl: string; workerId: string; concurrency: number },
  run: RunContainer = containerRunner(options.workerId),
): Promise<{ close(): Promise<void> }> {
  const { redisUrl, workerId, concurrency } = options;
  if (process.env.NODE_ENV === "production" && process.env.RUNNER_RUNTIME !== "runsc") {
    throw new Error("In production, candidate code needs gVisor. Set RUNNER_RUNTIME=runsc.");
  }
  const deleted = await deleteLeftovers(workerId);
  if (deleted > 0) log.warn({ workerId, deleted }, "Deleted containers left by an earlier worker");

  const worker = new Worker<unknown, RunResult>(
    RUN_QUEUE,
    async ({ data }) => {
      const job = runJobSchema.safeParse(data);
      if (!job.success) throw new UnrecoverableError("Invalid job");
      return executeJob(job.data, run);
    },
    {
      connection: { url: redisUrl, maxRetriesPerRequest: null },
      concurrency,
      // A live worker keeps renewing its lock. When one dies, its run is picked up again
      // after 10 to 15 seconds, and at most once.
      lockDuration: 10_000,
      stalledInterval: 5_000,
      maxStalledCount: 1,
    },
  );
  // Log IDs and statuses only, never code.
  worker.on("completed", (job, result) => log.info({ runId: job.id, status: result.status }, "Run finished"));
  worker.on("failed", (job, error) => log.error({ runId: job?.id, attempt: job?.attemptsMade, error: error.message }, "Run failed"));
  worker.on("error", (error) => log.error({ error: error.message }, "Worker error"));
  await worker.waitUntilReady();
  log.info({ workerId, concurrency }, "Worker ready");

  return { close: () => worker.close() };
}

if (import.meta.main) {
  const { REDIS_URL: redisUrl, WORKER_ID: workerId = hostname(), WORKER_CONCURRENCY } = process.env;
  if (!redisUrl) throw new Error("REDIS_URL is not set. Copy .env.example to .env.");
  const concurrency = Number(WORKER_CONCURRENCY) || Math.max(1, availableParallelism() - 1);
  const worker = await startWorker({ redisUrl, workerId, concurrency });

  const stop = async () => {
    log.info("Finishing current runs, then stopping");
    await worker.close();
    process.exit(0);
  };
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
}
