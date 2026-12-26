import { type ChildProcess, spawn } from "node:child_process";
import { once } from "node:events";
import { availableParallelism, cpus, release, totalmem, type } from "node:os";
import { fileURLToPath } from "node:url";
import { RUN_QUEUE } from "@shellby/core/queue";
import { Queue, QueueEvents } from "bullmq";
import { docker, WORKER_LABEL } from "worker/src/container.ts";

// Database 2, so a benchmark never touches development or test runs.
export const redisUrl = "redis://localhost:6379/2";
export const queue = new Queue(RUN_QUEUE, { connection: { url: redisUrl } });
export const events = new QueueEvents(RUN_QUEUE, { connection: { url: redisUrl } });

/** Starts a real worker process, as production does, and waits until it is ready. */
export async function startWorkerProcess(workerId: string, concurrency: number): Promise<ChildProcess> {
  const child = spawn(process.execPath, [fileURLToPath(new URL("../apps/worker/src/worker.ts", import.meta.url))], {
    env: { ...process.env, REDIS_URL: redisUrl, WORKER_ID: workerId, WORKER_CONCURRENCY: String(concurrency) },
    stdio: ["ignore", "pipe", "inherit"],
  });
  for await (const chunk of child.stdout!.iterator({ destroyOnReturn: false })) {
    if (String(chunk).includes("Worker ready")) break;
  }
  child.stdout!.resume();
  return child;
}

export async function kill(child: ChildProcess) {
  const exited = once(child, "exit");
  child.kill("SIGKILL");
  await exited;
}

export const countContainers = async (workerId: string) =>
  (await docker.listContainers({ filters: { label: [`${WORKER_LABEL}=${workerId}`] } })).length;

export async function printMachine() {
  const info = await docker.info();
  const gb = (bytes: number) => `${Math.round(bytes / 1024 ** 3)} GB`;
  console.log(`Date: ${new Date().toISOString().slice(0, 10)}`);
  console.log(`Machine: ${cpus()[0]?.model.trim()}, ${availableParallelism()} threads, ${gb(totalmem())} memory, ${type()} ${release()}`);
  console.log(`Docker: ${info.ServerVersion}, ${info.NCPU} CPUs, ${gb(info.MemTotal)} memory, runtime ${process.env.RUNNER_RUNTIME ?? "runc"}`);
}

export async function close() {
  await events.close();
  await queue.close();
}
