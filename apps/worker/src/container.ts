import { hostname } from "node:os";
import { type Duplex, Writable } from "node:stream";
import { LIMITS } from "@shellby/core/limits";
import type { Json, Language } from "@shellby/core/types";
import Docker from "dockerode";
import { z } from "zod";

export type ContainerInput = {
  language: Language;
  code: string;
  entrypoint: string;
  calls: { id: string; args: Json[] }[];
  timeoutMs: number;
};
export type ContainerOutcome = {
  end: "completed" | "timed_out" | "memory_limit" | "output_limit" | "crashed";
  returns: { id: string; value?: Json; error?: string; durationMs: number }[];
  output: string;
  elapsedMs: number;
};
export type RunContainer = (input: ContainerInput) => Promise<ContainerOutcome>;

/** Shellby or Docker broke. The candidate's code is never the cause. */
export class InfrastructureError extends Error {
  override name = "InfrastructureError";
}

export const docker = new Docker();
export const WORKER_LABEL = "shellby.worker";
const CPU_SECONDS = (2 * LIMITS.runMs) / 1000;
const READY = '{"type":"ready"}\n';

const lineSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("return"), id: z.string(), value: z.json(), durationMs: z.number() }),
  z.object({ type: z.literal("error"), id: z.string(), message: z.string(), durationMs: z.number() }),
]);

/**
 * Runs one batch of calls in a new locked container, then deletes the container. The label
 * lets a restarted worker find what it left behind.
 */
export const containerRunner = (workerId: string): RunContainer => async (input) => {
  let container: Docker.Container | undefined;
  try {
    container = await docker.createContainer(containerOptions(input.language, workerId));
    return await runInside(container, input);
  } catch (cause) {
    if (cause instanceof InfrastructureError) throw cause;
    throw new InfrastructureError("Docker could not run the container", { cause });
  } finally {
    await container?.remove({ force: true, v: true }).catch((cause) => {
      throw new InfrastructureError("Docker could not delete the container", { cause });
    });
  }
};

export const runContainer = containerRunner(hostname());

function containerOptions(language: Language, workerId: string): Docker.ContainerCreateOptions {
  return {
    Image: `shellby-${language}:dev`,
    Labels: { [WORKER_LABEL]: workerId },
    User: "65534:65534",
    AttachStdin: true,
    AttachStdout: true,
    AttachStderr: true,
    OpenStdin: true,
    StdinOnce: true,
    HostConfig: {
      Runtime: process.env.RUNNER_RUNTIME ?? "runc",
      NetworkMode: "none",
      IpcMode: "none", // no /dev/shm, which would be writable space outside the /tmp limit
      ReadonlyRootfs: true,
      Tmpfs: { "/tmp": `rw,noexec,nosuid,size=${LIMITS.tmpBytes}` },
      CapDrop: ["ALL"],
      SecurityOpt: ["no-new-privileges"],
      PidsLimit: LIMITS.processes,
      Memory: LIMITS.memoryBytes,
      MemorySwap: LIMITS.memoryBytes, // same as Memory, so no swap
      NanoCpus: LIMITS.cpus * 1e9,
      // Never copy a crashed program's memory to the host. 1 is Linux's "skip" value; 0 still dumps.
      // The CPU limit is a safety net: Linux kills an endless loop even if the worker has died.
      Ulimits: [
        { Name: "core", Soft: 1, Hard: 1 },
        { Name: "cpu", Soft: CPU_SECONDS, Hard: CPU_SECONDS },
      ],
      Init: true,
      LogConfig: { Type: "none", Config: {} }, // printed text must not fill the server's disk
    },
  };
}

/**
 * Like dockerode's attach(), which also sends its options as a request body. Docker sometimes
 * passes that body to the container as standard input, so this sends an empty one.
 */
function attach(id: string): Promise<Duplex> {
  return new Promise((resolve, reject) => {
    docker.modem.dial(
      {
        path: `/containers/${id}/attach?`,
        method: "POST",
        isStream: true,
        hijack: true,
        file: Buffer.alloc(0),
        options: { stream: true, stdin: true, stdout: true, stderr: true },
        statusCodes: { 200: true, 404: "no such container", 500: "server error" },
      },
      (error: Error | null, stream: unknown) => (error ? reject(error) : resolve(stream as Duplex)),
    );
  });
}

async function runInside(container: Docker.Container, input: ContainerInput): Promise<ContainerOutcome> {
  const stream = await attach(container.id);

  let stoppedBy: "timed_out" | "output_limit" | undefined;
  let readyAt: number | undefined;
  let timer: NodeJS.Timeout | undefined;
  let fail: (error: Error) => void = () => {};
  const failure = new Promise<never>((_, reject) => (fail = reject));

  const stop = (reason: "timed_out" | "output_limit") => {
    if (stoppedBy) return;
    stoppedBy = reason;
    clearTimeout(timer);
    timer = setTimeout(() => fail(new InfrastructureError("The container did not stop")), LIMITS.startupMs);
    container.kill().catch((error: { statusCode?: number }) => {
      // 409 and 404 mean it had already stopped.
      if (error.statusCode !== 409 && error.statusCode !== 404) fail(error as Error);
    });
  };

  /** Keeps at most the output limit, and stops the container when there is more. */
  const collect = (onChunk: () => void = () => {}) => {
    let kept = Buffer.alloc(0);
    const sink = new Writable({
      write(chunk: Buffer, _encoding, done) {
        if (kept.length + chunk.length > LIMITS.outputBytes) stop("output_limit");
        kept = Buffer.concat([kept, chunk.subarray(0, LIMITS.outputBytes - kept.length)]);
        onChunk();
        done();
      },
    });
    return { sink, read: () => kept.toString() };
  };

  const output = collect();
  const protocol = collect(() => {
    if (readyAt !== undefined || !protocol.read().startsWith(READY)) return;
    clearTimeout(timer);
    readyAt = performance.now();
    timer = setTimeout(() => stop("timed_out"), input.timeoutMs);
  });
  docker.modem.demuxStream(stream, protocol.sink, output.sink);

  const closed = new Promise<void>((resolve) => stream.on("close", resolve).on("end", resolve));
  stream.on("error", (error: Error) => fail(error));

  try {
    timer = setTimeout(() => fail(new InfrastructureError("The container took too long to start")), LIMITS.startupMs);
    await Promise.race([container.start(), failure]);
    const { code, entrypoint, calls } = input;
    // Don't end the stream here: on Windows that also closes the output side.
    stream.write(JSON.stringify({ code, entrypoint, calls }) + "\n");
    const [exit] = (await Promise.race([Promise.all([container.wait(), closed]), failure])) as [
      { StatusCode: number },
      void,
    ];
    if (readyAt === undefined) {
      // No candidate code has run yet, so this text is safe to log.
      throw new InfrastructureError(`The container exited with ${exit.StatusCode} before it was ready: ${output.read()}`);
    }
    const elapsedMs = performance.now() - readyAt;

    const returns = parseReturns(protocol.read());
    const { State } = await container.inspect();
    const allReturned = input.calls.every(({ id }) => returns.some((r) => r.id === id));
    const nodeOutOfMemory = exit.StatusCode === 134 && output.read().includes("JavaScript heap out of memory");

    let end: ContainerOutcome["end"] = "crashed";
    if (stoppedBy) end = stoppedBy;
    else if (allReturned) end = "completed";
    else if (State.OOMKilled || nodeOutOfMemory) end = "memory_limit";
    return { end, returns, output: output.read(), elapsedMs };
  } finally {
    clearTimeout(timer);
    stream.destroy();
  }
}

/** The candidate can write here too, so skip bad lines and keep only the first result per call. */
function parseReturns(protocol: string): ContainerOutcome["returns"] {
  const returns = new Map<string, ContainerOutcome["returns"][number]>();
  for (const text of protocol.split("\n")) {
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      continue;
    }
    const line = lineSchema.safeParse(json).data;
    if (!line || returns.has(line.id)) continue;
    const { id, durationMs } = line;
    returns.set(id, line.type === "return" ? { id, value: line.value, durationMs } : { id, error: line.message, durationMs });
  }
  return [...returns.values()];
}
