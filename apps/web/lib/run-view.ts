import type { Json, Language, RunStatus, TestResult } from "@shellby/core/types";
import type { QuestionTest, runs } from "@shellby/db/schema";
import type { Access } from "./rooms.ts";

type Run = typeof runs.$inferSelect;
export type TestView = {
  hidden: boolean;
  outcome: TestResult["outcome"];
  input?: Json[];
  expected?: Json;
  actual?: Json;
  error?: string;
  durationMs?: number;
};
export type RunView = {
  id: string;
  status: RunStatus;
  language: Language;
  output: string;
  tests: TestView[];
  durationMs?: number;
};

/** What this person may see of a run. The only way a run leaves the server. */
export function toRunView(run: Run, tests: QuestionTest[], role: Access["role"]): RunView {
  const view: RunView = {
    id: run.id,
    status: run.status,
    language: run.language,
    output: run.result?.output ?? "",
    tests: (run.result?.tests ?? []).map((result) => {
      const test = tests.find(({ id }) => id === result.testId);
      const hidden = result.hidden || test?.hidden !== false;
      if (hidden && role !== "interviewer") {
        return { hidden, outcome: result.outcome === "passed" ? "passed" : "failed" };
      }
      const { outcome, actual, error, durationMs } = result;
      return { hidden, outcome, input: test?.args, expected: test?.expected, actual, error, durationMs };
    }),
  };
  // The total includes hidden tests, so for candidates it would give away their timing.
  if (role === "interviewer") view.durationMs = run.result?.durationMs;
  return view;
}
