import type { RunJob } from "@shellby/core/types";
import type { questions, runs } from "./schema.ts";

/** Everything the runner needs for one run. The function name and tests come from the question. */
export function toRunJob(
  run: Pick<typeof runs.$inferSelect, "id" | "language" | "code">,
  question: Pick<typeof questions.$inferSelect, "entrypoints" | "tests">,
): RunJob {
  const pick = (hidden: boolean) =>
    question.tests.filter((test) => test.hidden === hidden).map(({ id, args, expected }) => ({ id, args, expected }));
  return {
    runId: run.id,
    language: run.language,
    code: run.code,
    entrypoint: question.entrypoints[run.language],
    visibleTests: pick(false),
    hiddenTests: pick(true),
  };
}
