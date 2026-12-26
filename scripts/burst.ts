// Adds many runs at once and checks that each finishes exactly once with the right status.
import { randomUUID } from "node:crypto";
import { availableParallelism } from "node:os";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";
import { enqueueRun } from "@shellby/core/queue";
import { runResultSchema } from "@shellby/core/schemas";
import type { Language } from "@shellby/core/types";
import { close, countContainers, events, kill, printMachine, queue, startWorkerProcess } from "./bench.ts";

const WORKER_ID = "bench-burst";
const { values } = parseArgs({
  // pnpm passes a bare "--" through when it is used
  args: process.argv.slice(2).filter((arg) => arg !== "--"),
  options: { runs: { type: "string", default: "1000" } },
});
const total = Number(values.runs);
const concurrency = Math.max(1, availableParallelism() - 1);

const code: Record<"passed" | "failed" | "timed_out", Record<Language, string>> = {
  passed: { javascript: "function add(a, b) { return a + b; }", python: "def add(a, b):\n    return a + b" },
  failed: { javascript: "function add(a, b) { return a - b; }", python: "def add(a, b):\n    return a - b" },
  timed_out: { javascript: "function add() { for (;;); }", python: "def add(a, b):\n    while True: pass" },
};
// In every 10 runs: 7 correct, 2 wrong, 1 endless loop. Each group of 10 uses one language.
const runs = Array.from({ length: total }, (_, i) => {
  const expected = i % 10 < 7 ? "passed" : i % 10 < 9 ? "failed" : "timed_out";
  const language: Language = Math.floor(i / 10) % 2 ? "python" : "javascript";
  return { runId: randomUUID(), expected: expected as keyof typeof code, language };
});

await queue.obliterate({ force: true });
await events.waitUntilReady();
const finishes = new Map<string, number>();
let failures = 0;
events.on("completed", ({ jobId }) => finishes.set(jobId, (finishes.get(jobId) ?? 0) + 1));
events.on("failed", ({ failedReason }) => {
  failures++;
  console.error("Gave up on a run:", failedReason);
});

const worker = await startWorkerProcess(WORKER_ID, concurrency);
await printMachine();
console.log(`Adding ${total} runs for ${concurrency} at a time`);

const start = performance.now();
await Promise.all(
  runs.map(({ runId, expected, language }) =>
    enqueueRun(queue, {
      runId,
      language,
      code: code[expected][language],
      entrypoint: "add",
      visibleTests: [{ id: "v1", args: [1, 2], expected: 3 }, { id: "v2", args: [5, 5], expected: 10 }],
      hiddenTests: [{ id: "h1", args: [-1, 4], expected: 3 }, { id: "h2", args: [7, 3], expected: 10 }],
    }),
  ),
);
const addedMs = performance.now() - start;

let mostContainers = 0;
let lastCount = 0;
let lastProgress = performance.now();
let lastPrint = 0;
while (finishes.size + failures < total) {
  await sleep(500);
  mostContainers = Math.max(mostContainers, await countContainers(WORKER_ID));
  const count = finishes.size + failures;
  if (count > lastCount) [lastCount, lastProgress] = [count, performance.now()];
  if (performance.now() - lastProgress > 60_000) {
    console.error("Nothing finished for 60 seconds, so stopping");
    break;
  }
  if (performance.now() - lastPrint > 20_000) {
    lastPrint = performance.now();
    console.log(`  ${count} of ${total} finished`);
  }
}
const seconds = (performance.now() - start) / 1000;
await sleep(1_000); // time for any wrong second finish to show up

let lost = 0;
let repeated = 0;
let retried = 0;
let wrong = 0;
const waits: number[] = [];
for (const { runId, expected } of runs) {
  const job = await queue.getJob(runId);
  const result = runResultSchema.safeParse(job?.returnvalue).data;
  if (!job || !result) {
    lost++;
    continue;
  }
  if (finishes.get(runId) !== 1) repeated++;
  if (job.attemptsStarted !== 1) retried++;
  if (result.status !== expected) {
    wrong++;
    console.error(`Expected ${expected}, got ${result.status}`);
  }
  waits.push(job.processedOn! - job.timestamp);
}
waits.sort((a, b) => a - b);
const wait = (share: number) => `${((waits[Math.ceil(waits.length * share) - 1] ?? 0) / 1000).toFixed(1)} s`;

console.log(`Finished: ${total - lost} of ${total}`);
console.log(`Lost: ${lost}, finished more than once: ${repeated}, retried: ${retried}, wrong status: ${wrong}`);
console.log(`Time to add all runs: ${(addedMs / 1000).toFixed(1)} s`);
console.log(`Total time: ${seconds.toFixed(1)} s, ${(total / seconds).toFixed(2)} runs per second`);
console.log(`Waiting time: median ${wait(0.5)}, 95th percentile ${wait(0.95)}`);
console.log(`Most containers at once: ${mostContainers}, left behind: ${await countContainers(WORKER_ID)}`);

await kill(worker);
await close();
process.exitCode = lost || repeated || wrong ? 1 : 0;
