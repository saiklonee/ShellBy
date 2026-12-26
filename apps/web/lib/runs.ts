import { LIMITS } from "@shellby/core/limits";
import { enqueueRun, RUN_QUEUE } from "@shellby/core/queue";
import type { Language } from "@shellby/core/types";
import { db } from "@shellby/db/client";
import { and, count, eq, gt, inArray } from "@shellby/db/orm";
import { toRunJob } from "@shellby/db/run-job";
import { questions, rooms, runs } from "@shellby/db/schema";
import { Queue } from "bullmq";
import type { Access } from "./rooms.ts";

let queue: Queue | undefined;
/** Connects on first use, so building the site doesn't need Redis. */
export function runQueue() {
  if (!queue) {
    queue = new Queue(RUN_QUEUE, { connection: { url: process.env.REDIS_URL! } });
    queue.on("error", (error) => console.error(`Queue error: ${error.message}`));
  }
  return queue;
}

export async function createRun(input: { access: Access; language: Language; code: string }): Promise<
  | { ok: true; runId: string }
  | { ok: false; reason: "active"; runId: string }
  | { ok: false; reason: "rate" | "ended" }
> {
  const { access, language, code } = input;
  const created = await db.transaction(async (tx) => {
    // Locking the room makes requests that arrive together take turns.
    const [found] = await tx
      .select({ status: rooms.status, question: questions })
      .from(rooms)
      .innerJoin(questions, eq(questions.id, rooms.questionId))
      .where(eq(rooms.id, access.roomId))
      .for("update", { of: rooms });
    if (!found || found.status === "ended") return { ok: false, reason: "ended" } as const;

    const inRoom = eq(runs.roomId, access.roomId);
    const [active] = await tx
      .select({ id: runs.id })
      .from(runs)
      .where(and(inRoom, inArray(runs.status, ["queued", "running"])));
    if (active) return { ok: false, reason: "active", runId: active.id } as const;

    const [recent] = await tx
      .select({ count: count() })
      .from(runs)
      .where(and(inRoom, gt(runs.createdAt, new Date(Date.now() - 60_000))));
    if (recent!.count >= LIMITS.runsPerRoomPerMinute) return { ok: false, reason: "rate" } as const;

    const [run] = await tx
      .insert(runs)
      .values({ roomId: access.roomId, requestedBy: access.role, language, code })
      .returning();
    return { ok: true, runId: run!.id, job: toRunJob(run!, found.question) } as const;
  });
  if (!created.ok) return created;

  // The run is saved, so if the queue is slow or down, `sync` adds it within 30 seconds.
  const added = enqueueRun(runQueue(), created.job).catch((error: Error) =>
    console.error(`Run ${created.runId} was not queued: ${error.message}`),
  );
  await Promise.race([added, new Promise((resolve) => setTimeout(resolve, 2_000))]);
  return { ok: true, runId: created.runId };
}
