// Sends one real run through the queue and checks that it passes. Run daily on the app server.
import { randomUUID } from "node:crypto";
import { enqueueRun, RUN_QUEUE } from "@shellby/core/queue";
import { Queue, QueueEvents } from "bullmq";

const url = process.env.REDIS_URL;
if (!url) throw new Error("REDIS_URL is not set.");
const queue = new Queue(RUN_QUEUE, { connection: { url } });
const events = new QueueEvents(RUN_QUEUE, { connection: { url } });
await events.waitUntilReady();

const runId = randomUUID();
const test = (id: string, a: number, b: number) => ({ id, args: [a, b], expected: a + b });
await enqueueRun(queue, {
  runId,
  language: "python",
  code: "def add(a, b):\n    return a + b",
  entrypoint: "add",
  visibleTests: [test("v1", 1, 2)],
  hiddenTests: [test("h1", 3, 4)],
});
const job = await queue.getJob(runId);
const status = await job!
  .waitUntilFinished(events, 120_000)
  .then((result) => result.status as string, (error: Error) => error.message);
console.log(`${new Date().toISOString()} daily check: ${status}`);
process.exit(status === "passed" ? 0 : 1);
