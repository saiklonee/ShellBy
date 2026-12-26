// Kills a worker in the middle of a run and checks that another worker finishes the run.
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { enqueueRun } from "@shellby/core/queue";
import { close, countContainers, events, kill, printMachine, queue, startWorkerProcess } from "./bench.ts";

const WORKER_ID = "bench-crash";

await queue.obliterate({ force: true });
await events.waitUntilReady();
await printMachine();

const first = await startWorkerProcess(WORKER_ID, 1);
const runId = randomUUID();
await enqueueRun(queue, {
  runId,
  language: "python",
  code: "import time\ndef slow():\n    time.sleep(3)\n    return 1",
  entrypoint: "slow",
  visibleTests: [{ id: "v1", args: [], expected: 1 }],
  hiddenTests: [],
});
while ((await countContainers(WORKER_ID)) === 0) await sleep(50);
await kill(first);
const killedAt = performance.now();
const abandoned = await countContainers(WORKER_ID);
console.log(`Killed the worker during the run. Containers left running: ${abandoned}`);

const second = await startWorkerProcess(WORKER_ID, 1);
console.log(`Started another worker. Containers left running: ${await countContainers(WORKER_ID)}`);

const job = await queue.getJob(runId);
const result = await job!.waitUntilFinished(events, 60_000);
const seconds = (performance.now() - killedAt) / 1000;
const finished = await queue.getJob(runId);
console.log(`Status: ${result.status}, started ${finished?.attemptsStarted} times`);
console.log(`Time from crash to result: ${seconds.toFixed(1)} s`);

await kill(second);
await close();
process.exitCode = result.status === "passed" && abandoned === 1 && finished?.attemptsStarted === 2 ? 0 : 1;
