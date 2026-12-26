import { z } from "zod";
import { LIMITS } from "./limits.ts";
import type { RunJob, RunResult } from "./types.ts";

const testCaseSchema = z.object({
  id: z.string().min(1),
  args: z.array(z.json()),
  expected: z.json(),
});

export const codeSchema = z
  .string()
  .refine((code) => new TextEncoder().encode(code).length <= LIMITS.codeBytes, "Code is over 64 KB")
  .refine((code) => !code.includes("\0"), "Code can't contain empty (NUL) characters");

export const runJobSchema: z.ZodType<RunJob> = z.object({
  runId: z.string().min(1),
  language: z.enum(["javascript", "python"]),
  code: codeSchema,
  entrypoint: z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/),
  visibleTests: z.array(testCaseSchema),
  hiddenTests: z.array(testCaseSchema),
});

export const runResultSchema: z.ZodType<RunResult> = z.object({
  status: z.enum([
    "queued",
    "running",
    "passed",
    "failed",
    "runtime_error",
    "timed_out",
    "memory_limit",
    "output_limit",
    "internal_error",
  ]),
  tests: z.array(
    z.object({
      testId: z.string(),
      hidden: z.boolean(),
      outcome: z.enum(["passed", "failed", "error", "timed_out", "not_run"]),
      actual: z.json().optional(),
      error: z.string().optional(),
      durationMs: z.number().optional(),
    }),
  ),
  output: z.string(),
  durationMs: z.number(),
});

/** What an interviewer rates, in the order shown. There is no total on purpose. */
export const SCORE_AREAS = {
  understanding: "Understanding the problem",
  quality: "Code quality",
  testing: "Testing and debugging",
  communication: "Communication",
} as const;
export type ScoreArea = keyof typeof SCORE_AREAS;

const ratingSchema = z.strictObject({
  score: z.int().min(1).max(4),
  reason: z.string("Write a reason for each rating").trim().min(1, "Write a reason for each rating").max(2_000),
});
export const scorecardSchema = z.strictObject({
  ratings: z.partialRecord(z.enum(Object.keys(SCORE_AREAS) as [ScoreArea, ...ScoreArea[]]), ratingSchema),
  notes: z.string().max(10_000),
});
export type Scorecard = z.infer<typeof scorecardSchema>;
