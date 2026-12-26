import type { Queue } from "bullmq";
import { LIMITS } from "./limits.ts";
import type { RunJob } from "./types.ts";

export const RUN_QUEUE = "runs";

const KEEP_SECONDS = 60 * 60;

/** Adding the same run twice is safe: the run ID is the job ID, and the queue ignores a repeat. */
export async function enqueueRun(queue: Queue, job: RunJob): Promise<void> {
  await queue.add("run", job, {
    jobId: job.runId,
    attempts: 1 + LIMITS.retries,
    removeOnComplete: { age: KEEP_SECONDS },
    removeOnFail: { age: KEEP_SECONDS },
  });
}
