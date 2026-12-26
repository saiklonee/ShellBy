import type { RunJob } from "@shellby/core/types";
import { deleteLeftovers } from "./cleanup.ts";
import { containerRunner } from "./container.ts";
import { executeJob } from "./execute.ts";

const workerId = "demo"; // its own ID, so it never touches a real worker's containers
const runContainer = containerRunner(workerId);

const job = {
  runId: "demo",
  language: "javascript",
  entrypoint: "add",
  visibleTests: [{ id: "Test 1", args: [1, 2], expected: 3 }],
  hiddenTests: [{ id: "Hidden 1", args: [-5, 5], expected: 0 }],
} satisfies Omit<RunJob, "code">;

const correct = "function add(a, b) { return a + b; }";
const demos = [
  ["A correct solution", correct],
  ["A wrong solution", "function add(a, b) { return a - b; }"],
  ["An infinite loop", "function add(a, b) { while (true) {} }"],
  ["The next run still works", correct],
] as const;

await deleteLeftovers(workerId); // in case the last demo was stopped halfway
for (const [title, code] of demos) {
  console.log(`\n${title}\n  ${code}`);
  const result = await executeJob({ ...job, code }, runContainer);
  console.log(`  Status: ${result.status} (${Math.round(result.durationMs)} ms)`);
  for (const test of result.tests) {
    const detail = test.outcome === "failed" ? `, got ${JSON.stringify(test.actual)}` : "";
    console.log(`  ${test.testId}: ${test.outcome}${detail}`);
  }
}
