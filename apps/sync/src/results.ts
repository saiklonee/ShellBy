import { enqueueRun, RUN_QUEUE } from "@shellby/core/queue";
import { runResultSchema } from "@shellby/core/schemas";
import type { RunResult } from "@shellby/core/types";
import { db } from "@shellby/db/client";
import { and, eq, inArray } from "@shellby/db/orm";
import { toRunJob } from "@shellby/db/run-job";
import { questions, rooms, runs } from "@shellby/db/schema";
import { Queue, QueueEvents } from "bullmq";
import type { Logger } from "pino";

const UNFINISHED = ["queued", "running"] as const;

/**
 * Copies what happens in the queue into the database, then calls `changed`. The runner server
 * can't reach the database, so this is the only place results are saved.
 */
export function followRuns(options: {
  redisUrl: string;
  recheckMs: number;
  log: Logger;
  changed: (roomId: string, runId: string) => void;
}) {
  const { redisUrl, recheckMs, log, changed } = options;
  const queue = new Queue(RUN_QUEUE, { connection: { url: redisUrl } });
  const events = new QueueEvents(RUN_QUEUE, { connection: { url: redisUrl } });

  /** Moves an unfinished run forward. Finished runs never change, so repeating this is safe. */
  async function save(runId: string, status: RunResult["status"], result?: RunResult) {
    const [saved] = await db
      .update(runs)
      .set(status === "running" ? { status } : { status, result, finishedAt: new Date() })
      .where(and(eq(runs.id, runId), inArray(runs.status, status === "running" ? ["queued"] : [...UNFINISHED])))
      .returning({ roomId: runs.roomId });
    if (saved) changed(saved.roomId, runId);
  }

  /** Makes the database match the queue for one run. */
  async function check(runId: string) {
    // State first: a job read before it completes has no result in it yet.
    const state = await queue.getJobState(runId);
    if (state === "active") await save(runId, "running");
    else if (state === "failed") await save(runId, "internal_error");
    else if (state === "completed") {
      const result = runResultSchema.safeParse((await queue.getJob(runId))?.returnvalue);
      if (result.success) await save(runId, result.data.status, storable(result.data));
      else await save(runId, "internal_error");
    } else if (state === "unknown") await enqueueAgain(runId);
  }

  async function enqueueAgain(runId: string) {
    const [found] = await db
      .select({ run: runs, question: questions })
      .from(runs)
      .innerJoin(rooms, eq(rooms.id, runs.roomId))
      .innerJoin(questions, eq(questions.id, rooms.questionId))
      .where(and(eq(runs.id, runId), inArray(runs.status, [...UNFINISHED])));
    if (!found) return;
    log.warn({ runId }, "Run was missing from the queue, so it was added again");
    await enqueueRun(queue, toRunJob(found.run, found.question));
  }

  async function announce(runId: string) {
    const [run] = await db.select({ roomId: runs.roomId }).from(runs).where(eq(runs.id, runId));
    if (run) changed(run.roomId, runId);
  }

  // Events can be missed while this program or Redis is down.
  let checking = false;
  async function checkUnfinished() {
    if (checking) return;
    checking = true;
    try {
      const unfinished = await db.select({ id: runs.id }).from(runs).where(inArray(runs.status, [...UNFINISHED]));
      for (const { id } of unfinished) await check(id).catch(report(id));
    } finally {
      checking = false;
    }
  }

  const report = (runId?: string) => (error: Error) => log.error({ runId, error: error.message }, "Run update failed");
  events.on("waiting", ({ jobId }) => void announce(jobId).catch(report(jobId)));
  for (const event of ["active", "completed", "failed"] as const) {
    events.on(event, ({ jobId }: { jobId: string }) => void check(jobId).catch(report(jobId)));
  }
  events.on("error", report());
  queue.on("error", report());

  void events.waitUntilReady().then(checkUnfinished).catch(report());
  const timer = setInterval(() => void checkUnfinished().catch(report()), recheckMs);

  return {
    async close() {
      clearInterval(timer);
      await events.close();
      await queue.close();
    },
  };
}

/** Candidate code can return characters that PostgreSQL refuses in JSON: NUL and half an emoji. */
function storable(result: RunResult): RunResult {
  const text = JSON.stringify(result).replace(/\\(u0000|ud[89a-f]..|.)/g, (escape) =>
    /^\\u(0000|d)/.test(escape) ? "\\ufffd" : escape,
  );
  return JSON.parse(text);
}
