import { isDeepStrictEqual } from "node:util";
import { LIMITS } from "@shellby/core/limits";
import type { Json, RunJob, RunResult, TestCase, TestResult } from "@shellby/core/types";
import type { ContainerOutcome, RunContainer } from "./container.ts";

const UNFINISHED = {
  completed: "No result was returned",
  timed_out: "Stopped when time ran out",
  memory_limit: "Stopped after using too much memory",
  output_limit: "Stopped because it printed too much",
  crashed: "The program exited before finishing",
} as const;

/** Runs visible then hidden tests in separate containers, and judges the answers out here. */
export async function executeJob(job: RunJob, run: RunContainer): Promise<RunResult> {
  const runTests = (tests: TestCase[], timeoutMs: number) =>
    run({
      language: job.language,
      code: job.code,
      entrypoint: job.entrypoint,
      calls: tests.map(({ id, args }) => ({ id, args })), // expected answers stay out here
      timeoutMs,
    });

  const visible = await runTests(job.visibleTests, LIMITS.runMs);
  const tests = judge(job.visibleTests, visible, false);
  const ends = [visible.end];
  let durationMs = visible.elapsedMs;

  if (job.hiddenTests.length > 0) {
    const timeLeft = LIMITS.runMs - visible.elapsedMs;
    if (isLimit(visible.end) || timeLeft <= 0) {
      if (!isLimit(visible.end)) ends.push("timed_out");
      tests.push(
        ...job.hiddenTests.map(({ id }) => ({ testId: id, hidden: true, outcome: "not_run" as const })),
      );
    } else {
      const hidden = await runTests(job.hiddenTests, timeLeft);
      tests.push(...judge(job.hiddenTests, hidden, true));
      ends.push(hidden.end);
      durationMs += hidden.elapsedMs;
    }
  }

  return { status: finalStatus(ends, tests), tests, output: visible.output, durationMs };
}

function isLimit(end: ContainerOutcome["end"]): end is "timed_out" | "memory_limit" | "output_limit" {
  return end === "timed_out" || end === "memory_limit" || end === "output_limit";
}

function finalStatus(ends: ContainerOutcome["end"][], tests: TestResult[]): RunResult["status"] {
  const limit = ends.find(isLimit);
  if (limit) return limit;
  if (ends.includes("crashed") || tests.some((t) => t.outcome === "error")) return "runtime_error";
  return tests.every((t) => t.outcome === "passed") ? "passed" : "failed";
}

function judge(tests: TestCase[], outcome: ContainerOutcome, hidden: boolean): TestResult[] {
  let stopped = false;
  return tests.map(({ id, expected }): TestResult => {
    const base = { testId: id, hidden };
    const returned = outcome.returns.find((r) => r.id === id);
    if (!returned) {
      // Calls run in order, so the first one without a result is where the program stopped.
      if (stopped) return { ...base, outcome: "not_run" };
      stopped = true;
      return {
        ...base,
        outcome: outcome.end === "timed_out" ? "timed_out" : "error",
        error: UNFINISHED[outcome.end],
      };
    }
    const { value = null, error, durationMs } = returned;
    if (error !== undefined) return { ...base, outcome: "error", error, durationMs };
    return { ...base, outcome: sameJson(value, expected) ? "passed" : "failed", actual: value, durationMs };
  });
}

function sameJson(a: Json, b: Json) {
  // The round trip turns -0 into 0, which strict equality would call different.
  const plain = (value: Json): unknown => JSON.parse(JSON.stringify(value));
  return isDeepStrictEqual(plain(a), plain(b));
}
