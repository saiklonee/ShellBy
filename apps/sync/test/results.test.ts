import { randomUUID } from "node:crypto";
import { RUN_QUEUE } from "@shellby/core/queue";
import type { RunResult } from "@shellby/core/types";
import { db } from "@shellby/db/client";
import { eq } from "@shellby/db/orm";
import { runs } from "@shellby/db/schema";
import { seed } from "@shellby/db/seed";
import { Worker } from "bullmq";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import { createRun, runQueue } from "web/lib/runs.ts";
import { prepareTestDb } from "../../../packages/db/test/prepare.ts";
import { closeClients, connect, makeRoom, passFor, startTestSync } from "./helpers.ts";

let sync: Awaited<ReturnType<typeof startTestSync>> | undefined;
let worker: Worker | undefined;
let roomId: string;

beforeAll(async () => {
  await prepareTestDb();
  await seed();
});
beforeEach(async () => {
  await runQueue().obliterate({ force: true });
  ({ roomId } = await makeRoom());
});
afterEach(async () => {
  closeClients();
  await worker?.close();
  await sync?.close();
  sync = worker = undefined;
});
afterAll(async () => {
  await runQueue().close();
  await db.$client.end();
});

const passed: RunResult = { status: "passed", tests: [], output: "SECRET", durationMs: 5 };
/** Stands in for the runner server. */
function startFakeWorker(work: () => Promise<unknown>) {
  worker = new Worker(RUN_QUEUE, work, { connection: { url: process.env.REDIS_URL!, maxRetriesPerRequest: null } });
}
async function start() {
  const created = await createRun({ access: { roomId, role: "candidate", name: "Ravi" }, language: "python", code: "x" });
  if (!created.ok) throw new Error(created.reason);
  return created.runId;
}
const read = async (id: string) => (await db.select().from(runs).where(eq(runs.id, id)))[0]!;
const status = (id: string) => expect.poll(async () => (await read(id)).status, { timeout: 8_000 });

test("saves the result and tells the room only which run changed", async () => {
  sync = await startTestSync();
  const client = connect(sync.url, roomId, await passFor(roomId, "candidate"));
  await expect.poll(() => client.events).toContain("synced");
  startFakeWorker(async () => passed);
  const id = await start();
  await status(id).toBe("passed");
  expect(await read(id)).toMatchObject({ result: passed, finishedAt: expect.any(Date) });
  await expect.poll(() => client.messages.length).toBeGreaterThan(0);
  for (const message of client.messages) expect(JSON.parse(message)).toEqual({ type: "run-changed", runId: id });
});

test("shows a run as running while it works", async () => {
  sync = await startTestSync();
  let release = () => {};
  startFakeWorker(() => new Promise((resolve) => (release = () => resolve(passed))));
  const id = await start();
  await status(id).toBe("running");
  release();
  await status(id).toBe("passed");
});

test("a result missed while sync is down is saved after it restarts", async () => {
  startFakeWorker(async () => passed);
  const id = await start();
  await expect.poll(async () => (await runQueue().getJob(id))?.finishedOn).toBeTruthy();
  expect((await read(id)).status).toBe("queued");
  sync = await startTestSync();
  await status(id).toBe("passed");
});

test("a run that never reached the queue is added again", async () => {
  const id = randomUUID();
  await db.insert(runs).values({ id, roomId, requestedBy: "candidate", language: "python", code: "x" });
  startFakeWorker(async () => passed);
  sync = await startTestSync();
  await status(id).toBe("passed");
});

test("a run that fails twice, or returns nonsense, becomes an internal error", async () => {
  sync = await startTestSync();
  let calls = 0;
  startFakeWorker(async () => {
    if (++calls <= 2) throw new Error("broken");
    return { status: "great" };
  });
  const first = await start();
  await status(first).toBe("internal_error");
  expect(calls).toBe(2);
  const second = await start();
  await status(second).toBe("internal_error");
});

test("saves text the database can't store as it is", async () => {
  sync = await startTestSync();
  const tricky = "a\u0000b\ud800c \\u0000 \\\u0000 🙂";
  startFakeWorker(async () => ({
    ...passed,
    output: tricky,
    tests: [{ testId: "v1", hidden: false, outcome: "failed", actual: { "k\u0000": [tricky] } }],
  }));
  const id = await start();
  await status(id).toBe("passed");
  const clean = "a\ufffdb\ufffdc \\u0000 \\\ufffd 🙂";
  expect((await read(id)).result).toMatchObject({ output: clean, tests: [{ actual: { "k\ufffd": [clean] } }] });
});
