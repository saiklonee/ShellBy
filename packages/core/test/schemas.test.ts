import { expect, test } from "vitest";
import { runJobSchema, runResultSchema } from "../src/schemas.ts";
import type { RunJob, RunResult } from "../src/types.ts";

const job: RunJob = {
  runId: "run-1",
  language: "javascript",
  code: "function add(a, b) { return a + b; }",
  entrypoint: "add",
  visibleTests: [{ id: "v1", args: [1, 2], expected: 3 }],
  hiddenTests: [{ id: "h1", args: [[1], { a: null }], expected: "x" }],
};

test("accepts a valid job", () => {
  expect(runJobSchema.parse(job)).toEqual(job);
});

test("rejects an unsupported language", () => {
  expect(runJobSchema.safeParse({ ...job, language: "ruby" }).success).toBe(false);
});

test("measures the code limit in UTF-8 bytes, not characters", () => {
  // "é" is one character but two bytes.
  expect(runJobSchema.safeParse({ ...job, code: "é".repeat(32_768) }).success).toBe(true);
  expect(runJobSchema.safeParse({ ...job, code: "é".repeat(32_768) + "a" }).success).toBe(false);
});

test.each(["", "2sum", "two-sum", "a.b", "add;evil()", "add\n"])(
  "rejects the entrypoint %j",
  (entrypoint) => {
    expect(runJobSchema.safeParse({ ...job, entrypoint }).success).toBe(false);
  },
);

test("checks run results", () => {
  const result: RunResult = {
    status: "failed",
    tests: [{ testId: "v1", hidden: false, outcome: "failed", actual: 4, durationMs: 0.2 }],
    output: "",
    durationMs: 12,
  };
  expect(runResultSchema.parse(result)).toEqual(result);
  expect(runResultSchema.safeParse({ ...result, status: "hired" }).success).toBe(false);
});
