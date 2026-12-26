import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { enqueueRun, RUN_QUEUE } from "@shellby/core/queue";
import type { RunJob, RunResult } from "@shellby/core/types";
import { Queue, QueueEvents } from "bullmq";
import Docker from "dockerode";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { type ContainerOutcome, InfrastructureError, type RunContainer } from "../src/container.ts";
import { startWorker } from "../src/worker.ts";

const redisUrl = process.env.REDIS_URL!;
const queue = new Queue(RUN_QUEUE, { connection: { url: redisUrl } });
const events = new QueueEvents(RUN_QUEUE, { connection: { url: redisUrl } });
const docker = new Docker();
let worker: Awaited<ReturnType<typeof startWorker>> | undefined;

beforeAll(() => events.waitUntilReady());
beforeEach(() => queue.obliterate({ force: true }));
afterEach(async () => {
  await worker?.close();
  worker = undefined;
});
afterAll(async () => {
  await events.close();
  await queue.close();
});

const newJob = (): RunJob => ({
  runId: randomUUID(),
  language: "javascript",
  code: "function add(a, b) { return a + b; }",
  entrypoint: "add",
  visibleTests: [{ id: "v1", args: [1, 2], expected: 3 }],
  hiddenTests: [],
});
const right: ContainerOutcome = {
  end: "completed", returns: [{ id: "v1", value: 3, durationMs: 1 }], output: "", elapsedMs: 5,
};

/** Starts a worker whose containers are played by `run`, and counts how often it is called. */
async function startFake(run: (call: number) => ContainerOutcome | Promise<ContainerOutcome>) {
  const counter = { calls: 0 };
  const fake: RunContainer = async () => run(++counter.calls);
  worker = await startWorker({ redisUrl, workerId: "test-worker", concurrency: 2 }, fake);
  return counter;
}
async function finish(runId: string): Promise<RunResult> {
  const job = await queue.getJob(runId);
  return job!.waitUntilFinished(events, 20_000);
}

test("completes a job in a real container", async () => {
  worker = await startWorker({ redisUrl, workerId: "test-worker", concurrency: 1 });
  const job = newJob();
  await enqueueRun(queue, job);
  expect(await finish(job.runId)).toMatchObject({ status: "passed", tests: [{ testId: "v1", outcome: "passed" }] });
});

test("runs a job once when it is added twice", async () => {
  const job = newJob();
  await enqueueRun(queue, job);
  await enqueueRun(queue, job);
  const counter = await startFake(() => right);
  await finish(job.runId);
  await enqueueRun(queue, job); // again, after it finished
  await sleep(500);
  expect(counter.calls).toBe(1);
});

test("does not retry a run that timed out", async () => {
  const counter = await startFake(() => ({ end: "timed_out", returns: [], output: "", elapsedMs: 5_000 }));
  const job = newJob();
  await enqueueRun(queue, job);
  expect((await finish(job.runId)).status).toBe("timed_out");
  await sleep(500);
  expect(counter.calls).toBe(1);
});

test("retries Shellby's own error once, then succeeds", async () => {
  const counter = await startFake((call) => {
    if (call === 1) throw new InfrastructureError("Docker is down");
    return right;
  });
  const job = newJob();
  await enqueueRun(queue, job);
  expect((await finish(job.runId)).status).toBe("passed");
  expect(counter.calls).toBe(2);
});

test("gives up after one retry", async () => {
  const counter = await startFake(() => {
    throw new InfrastructureError("Docker is down");
  });
  const job = newJob();
  await enqueueRun(queue, job);
  await expect(finish(job.runId)).rejects.toThrow("Docker is down");
  await sleep(500);
  expect(counter.calls).toBe(2);
});

test("refuses an invalid job without running or retrying it", async () => {
  const counter = await startFake(() => right);
  const job = { ...newJob(), entrypoint: "add; evil()" };
  await enqueueRun(queue, job);
  await expect(finish(job.runId)).rejects.toThrow("Invalid job");
  expect(counter.calls).toBe(0);
  expect((await queue.getJob(job.runId))?.attemptsMade).toBe(1);
});

test("closing finishes the current job and takes no new ones", async () => {
  let started = () => {};
  const running = new Promise<void>((resolve) => (started = resolve));
  const counter = await startFake(async () => {
    started();
    await sleep(500);
    return right;
  });
  const [first, second] = [newJob(), newJob()];
  await enqueueRun(queue, first);
  await running;
  const closing = worker!.close();
  await enqueueRun(queue, second);
  await closing;
  expect(await (await queue.getJob(first.runId))!.getState()).toBe("completed");
  expect(await (await queue.getJob(second.runId))!.getState()).toBe("waiting");
  expect(counter.calls).toBe(1);
});

test("deletes containers left by the same worker, and only those", async () => {
  const leave = async (workerId: string) => {
    const container = await docker.createContainer({
      Image: "shellby-python:dev",
      Entrypoint: ["sleep", "60"],
      Labels: { "shellby.worker": workerId },
    });
    await container.start();
    return container;
  };
  const [mine, other] = await Promise.all([leave("test-worker"), leave("another-worker")]);
  try {
    await startFake(() => right);
    await expect(mine.inspect()).rejects.toMatchObject({ statusCode: 404 });
    expect((await other.inspect()).State.Running).toBe(true);
  } finally {
    await other.remove({ force: true });
  }
});

test("refuses to start in production without gVisor", async () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("RUNNER_RUNTIME", "runc");
  await expect(startWorker({ redisUrl: process.env.REDIS_URL!, workerId: "production", concurrency: 1 })).rejects.toThrow("gVisor");
  vi.unstubAllEnvs();
});
