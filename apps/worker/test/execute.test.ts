import { LIMITS } from "@shellby/core/limits";
import { runResultSchema } from "@shellby/core/schemas";
import type { RunJob } from "@shellby/core/types";
import { expect, test } from "vitest";
import type { ContainerInput, ContainerOutcome } from "../src/container.ts";
import { executeJob } from "../src/execute.ts";

const job: RunJob = {
  runId: "run-1",
  language: "javascript",
  code: "code",
  entrypoint: "add",
  visibleTests: [
    { id: "v1", args: [1, 2], expected: 3 },
    { id: "v2", args: [2, 2], expected: 4 },
  ],
  hiddenTests: [
    { id: "h1", args: [5, 5], expected: 10 },
    { id: "h2", args: [0, 0], expected: 0 },
  ],
};

const visibleOk: ContainerOutcome = {
  end: "completed",
  returns: [
    { id: "v1", value: 3, durationMs: 1 },
    { id: "v2", value: 4, durationMs: 1 },
  ],
  output: "visible print",
  elapsedMs: 1_200,
};
const hiddenOk: ContainerOutcome = {
  end: "completed",
  returns: [
    { id: "h1", value: 10, durationMs: 1 },
    { id: "h2", value: 0, durationMs: 1 },
  ],
  output: "secret input 5 5",
  elapsedMs: 300,
};

/** Plays back the given outcomes in order and records what each container was sent. */
async function execute(outcomes: ContainerOutcome[], overrides: Partial<RunJob> = {}) {
  const inputs: ContainerInput[] = [];
  const result = await executeJob({ ...job, ...overrides }, async (input) => {
    inputs.push(input);
    const outcome = outcomes[inputs.length - 1];
    if (!outcome) throw new Error("unexpected container");
    return outcome;
  });
  expect(runResultSchema.parse(result)).toEqual(result);
  return { result, inputs, outcomes: result.tests.map((t) => t.outcome) };
}

test("passes when every answer is right", async () => {
  const { result, outcomes } = await execute([visibleOk, hiddenOk]);
  expect(result.status).toBe("passed");
  expect(outcomes).toEqual(["passed", "passed", "passed", "passed"]);
  expect(result.tests.map((t) => t.hidden)).toEqual([false, false, true, true]);
  expect(result.durationMs).toBe(1_500);
});

test("fails on one wrong hidden answer", async () => {
  const wrong = { ...hiddenOk, returns: [{ id: "h1", value: 11, durationMs: 1 }, hiddenOk.returns[1]!] };
  const { result, outcomes } = await execute([visibleOk, wrong]);
  expect(result.status).toBe("failed");
  expect(outcomes).toEqual(["passed", "passed", "failed", "passed"]);
  expect(result.tests[2]?.actual).toBe(11);
});

test("never sends expected answers to a container", async () => {
  const { inputs } = await execute([visibleOk, hiddenOk]);
  expect(inputs[0]?.calls).toEqual([{ id: "v1", args: [1, 2] }, { id: "v2", args: [2, 2] }]);
  expect(JSON.stringify(inputs)).not.toContain("expected");
});

test("gives the hidden container only the time that is left", async () => {
  const { inputs } = await execute([visibleOk, hiddenOk]);
  expect(inputs.map((i) => i.timeoutMs)).toEqual([LIMITS.runMs, LIMITS.runMs - 1_200]);
});

test("keeps the hidden container's output out of the result", async () => {
  const { result } = await execute([visibleOk, hiddenOk]);
  expect(result.output).toBe("visible print");
  expect(JSON.stringify(result)).not.toContain("secret");
});

test.each(["timed_out", "memory_limit", "output_limit"] as const)(
  "skips hidden tests when the visible container ends with %s",
  async (end) => {
    const { result, inputs, outcomes } = await execute([
      { end, returns: [visibleOk.returns[0]!], output: "", elapsedMs: 5_000 },
    ]);
    expect(inputs).toHaveLength(1);
    expect(result.status).toBe(end);
    expect(outcomes).toEqual(["passed", end === "timed_out" ? "timed_out" : "error", "not_run", "not_run"]);
  },
);

test("times out when the visible tests use up all the time", async () => {
  const { result, inputs, outcomes } = await execute([{ ...visibleOk, elapsedMs: LIMITS.runMs }]);
  expect(inputs).toHaveLength(1);
  expect(result.status).toBe("timed_out");
  expect(outcomes).toEqual(["passed", "passed", "not_run", "not_run"]);
});

test("a limit outranks a wrong answer and an error", async () => {
  const visible = {
    ...visibleOk,
    returns: [{ id: "v1", value: 9, durationMs: 1 }, { id: "v2", error: "boom", durationMs: 1 }],
  };
  const { result } = await execute([visible, { ...hiddenOk, end: "memory_limit" }]);
  expect(result.status).toBe("memory_limit");
});

test("an error outranks a wrong answer", async () => {
  const visible = {
    ...visibleOk,
    returns: [{ id: "v1", value: 9, durationMs: 1 }, { id: "v2", error: "boom", durationMs: 1 }],
  };
  const { result } = await execute([visible, hiddenOk]);
  expect(result.status).toBe("runtime_error");
  expect(result.tests[1]).toMatchObject({ outcome: "error", error: "boom" });
});

test("a crash is a runtime error", async () => {
  const crash: ContainerOutcome = { end: "crashed", returns: [], output: "", elapsedMs: 5 };
  const { result, outcomes } = await execute([crash, crash]);
  expect(result.status).toBe("runtime_error");
  expect(outcomes).toEqual(["error", "not_run", "error", "not_run"]);
});

test.each([
  ["object key order is ignored", { a: 1, b: 2 }, { b: 2, a: 1 }, "passed"],
  ["array order matters", [1, 2], [2, 1], "failed"],
  ["negative zero equals zero", 0, -0, "passed"],
  ["null is a real answer", null, null, "passed"],
  ["a number is not its string", 1, "1", "failed"],
] as const)("%s", async (_name, expected, value, status) => {
  const { result } = await execute(
    [{ ...visibleOk, returns: [{ id: "v1", value: structuredClone(value) as never, durationMs: 1 }] }],
    { visibleTests: [{ id: "v1", args: [], expected: structuredClone(expected) as never }], hiddenTests: [] },
  );
  expect(result.status).toBe(status);
});
