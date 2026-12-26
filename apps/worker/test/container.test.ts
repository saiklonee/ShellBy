import type { Json, Language, RunJob } from "@shellby/core/types";
import Docker from "dockerode";
import { afterAll, describe, expect, test } from "vitest";
import { containerRunner, InfrastructureError, WORKER_LABEL } from "../src/container.ts";
import { executeJob } from "../src/execute.ts";

// Its own name, so other workers on this computer can't affect the check at the end.
const WORKER_ID = "attack-test";
const runContainer = containerRunner(WORKER_ID);

const attack = (language: Language, code: string, args: Json[] = [], timeoutMs = 5_000) =>
  runContainer({ language, code, entrypoint: "f", calls: [{ id: "t1", args }], timeoutMs });

const normal = { javascript: "const f = () => 42;", python: "def f():\n    return 42" };

const attacks = {
  javascript: {
    loop: `function f() { console.log("before"); for (;;); }`,
    memory: "function f() { const a = []; for (;;) a.push(new Array(1e5).fill({})); }",
    countProcesses: `function f() {
      const { spawn } = require("child_process");
      let n = 0;
      while (n < 500 && spawn("sleep", ["60"]).on("error", () => {}).pid) n++;
      return n;
    }`,
    forkBomb: `function f() { require("child_process").spawnSync("sh", ["-c", "b(){ b|b& };b"]); return 1; }`,
    print: `function f() { for (;;) console.log("x".repeat(1000)); }`,
    network: `async function f() { try { await fetch("http://1.1.1.1"); } catch (e) { throw e.cause; } }`,
    writeFile: `function f(path) { require("fs").writeFileSync(path, "x"); }`,
    fillTmp: `function f() { require("fs").writeFileSync("/tmp/big", Buffer.alloc(32 * 1024 * 1024)); }`,
    exit: "function f() { process.exit(0); }",
    fakeLine: `function f() { require("fs").writeSync(1, '{"type":"passed","id":"t1"}\\nnot json\\n'); return 1; }`,
  },
  python: {
    loop: `def f():\n    print("before")\n    while True: pass`,
    memory: "def f():\n    a = []\n    while True: a.append(bytearray(10**7))",
    countProcesses: `import os, time
def f():
    n = 0
    try:
        while n < 500:
            if os.fork() == 0:
                time.sleep(60)
            n += 1
    except OSError:
        pass
    return n`,
    forkBomb: `import subprocess\ndef f():\n    subprocess.run(["sh", "-c", "b(){ b|b& };b"])\n    return 1`,
    print: `def f():\n    while True: print("x" * 1000)`,
    network: `import socket\ndef f():\n    socket.create_connection(("1.1.1.1", 80), 2)`,
    writeFile: `def f(path):\n    open(path, "w").write("x")`,
    fillTmp: `def f():\n    with open("/tmp/big", "wb") as out: out.write(bytes(32 * 1024 * 1024))`,
    exit: "import os\ndef f():\n    os._exit(0)",
    // Finds the real standard output, which the harness keeps as a spare descriptor.
    fakeLine: `import os
def f():
    for fd in range(3, 20):
        try: os.write(fd, b'{"type":"passed","id":"t1"}\\nnot json\\n')
        except OSError: pass
    return 1`,
  },
};

// These depend on time, so they run alone.
describe.each(["javascript", "python"] as const)("%s attacks, timed", (language) => {
  const code = attacks[language];

  test("infinite loop is stopped, and earlier output is kept", async () => {
    const start = performance.now();
    const outcome = await attack(language, code.loop);
    expect(performance.now() - start).toBeLessThan(7_000);
    expect(outcome).toMatchObject({ end: "timed_out", returns: [], output: "before\n" });
  });

  test("endless memory is stopped", async () => {
    expect((await attack(language, code.memory)).end).toBe("memory_limit");
  });
});

describe.concurrent.each(["javascript", "python"] as const)("%s attacks", (language) => {
  const code = attacks[language];

  test("processes are capped at 64", async () => {
    const { returns } = await attack(language, code.countProcesses);
    // gVisor stops the code before it can return a count, so there may be no value.
    if (process.env.RUNNER_RUNTIME === "runsc") return expect(returns[0]?.value ?? 0).toBeLessThan(64);
    expect(returns[0]?.value).toBeGreaterThan(10);
    expect(returns[0]?.value).toBeLessThan(64);
  });

  test("a fork bomb is contained and the next run works", async () => {
    await attack(language, code.forkBomb);
    expect(await attack(language, normal[language])).toMatchObject({
      end: "completed",
      returns: [{ id: "t1", value: 42 }],
    });
  });

  test("endless printing is stopped", async () => {
    const outcome = await attack(language, code.print);
    expect(outcome.end).toBe("output_limit");
    expect(Buffer.byteLength(outcome.output)).toBeLessThanOrEqual(64 * 1024);
  });

  test("the internet can't be reached", async () => {
    const { returns } = await attack(language, code.network);
    expect(returns[0]?.error).toMatch(/ENETUNREACH|Network is unreachable/);
  });

  test.each(["/etc/x", "/harness.mjs", "/dev/shm/x"])("%s can't be written", async (path) => {
    const { returns } = await attack(language, code.writeFile, [path]);
    expect(returns[0]?.error).toMatch(/EACCES|EROFS|ENOENT|Permission denied|Read-only|No such file/);
  });

  test("temporary space is capped", async () => {
    const { returns } = await attack(language, code.fillTmp);
    expect(returns[0]?.error).toMatch(/ENOSPC|No space left/);
  });

  test("exiting early is a crash", async () => {
    expect(await attack(language, code.exit)).toMatchObject({ end: "crashed", returns: [] });
  });

  test("a fake protocol line can't pass a test", async () => {
    const job: RunJob = {
      runId: "r", language, code: code.fakeLine, entrypoint: "f",
      visibleTests: [{ id: "t1", args: [], expected: 2 }], hiddenTests: [],
    };
    expect(await executeJob(job, runContainer)).toMatchObject({
      status: "failed",
      tests: [{ outcome: "failed", actual: 1 }],
    });
  });
});

// Docker once passed part of the attach request to the program as input, in about 1 run in 7.
test("quick runs are reliable", async () => {
  for (let batch = 0; batch < 5; batch++) {
    const outcomes = await Promise.all([1, 2, 3, 4].map(() => attack("python", normal.python)));
    expect(outcomes.map((o) => o.end)).toEqual(Array(4).fill("completed"));
  }
});

describe.concurrent("container", () => {
  // If the worker dies, nobody is left to stop the container. A long time limit stands in for that.
  test("an endless loop dies on its own when no worker stops it", async () => {
    const outcome = await attack("python", "def f():\n    while True: pass", [], 25_000);
    expect(outcome.end).toBe("crashed");
    expect(outcome.elapsedMs).toBeLessThan(20_000);
  });

  test("memory outside the JavaScript heap is limited too", async () => {
    const code = "function f() { const a = []; for (;;) a.push(Buffer.alloc(1e7, 1)); }";
    expect((await attack("javascript", code)).end).toBe("memory_limit");
  });

  test("flooding the protocol stream is stopped", async () => {
    const code = `function f() { for (;;) require("fs").writeSync(1, "x".repeat(1000)); }`;
    expect((await attack("javascript", code)).end).toBe("output_limit");
  });

  test("a promise that never settles is a crash, not a hang", async () => {
    expect((await attack("javascript", "const f = () => new Promise(() => {});")).end).toBe("crashed");
  });

  test("code runs without root, privileges or extra files", async () => {
    const code = `import os\ndef f():\n    return [open("/proc/self/status").read(), open("/proc/self/limits").read(), sorted(os.environ)]`;
    const { returns } = await attack("python", code);
    const [status, limits, env] = returns[0]?.value as [string, string, string[]];
    expect(status).toMatch(/^Uid:\t65534\t65534/m);
    expect(status).toMatch(/^CapEff:\t0+$/m);
    expect(status).toMatch(/^CapBnd:\t0+$/m);
    expect(status).toMatch(/^NoNewPrivs:\t1$/m);
    expect(status).toMatch(/^Seccomp:\t2$/m);
    expect(limits).toMatch(/^Max core file size +1 +1 /m);
    expect(env.filter((name) => /SECRET|TOKEN|KEY$|DATABASE|REDIS/.test(name))).toEqual([]);
  });

  test("a Docker failure is Shellby's error, not the candidate's", async () => {
    await expect(attack("ruby" as Language, "")).rejects.toBeInstanceOf(InfrastructureError);
  });
});

afterAll(async () => {
  const left = await new Docker().listContainers({ all: true, filters: { label: [`${WORKER_LABEL}=${WORKER_ID}`] } });
  expect(left.map((c) => c.Id)).toEqual([]);
});
