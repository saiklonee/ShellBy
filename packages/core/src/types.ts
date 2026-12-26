export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type Language = "javascript" | "python";
export type RunStatus =
  | "queued"
  | "running"
  | "passed"
  | "failed"
  | "runtime_error"
  | "timed_out"
  | "memory_limit"
  | "output_limit"
  | "internal_error";
export type TestCase = { id: string; args: Json[]; expected: Json };
export type RunJob = {
  runId: string;
  language: Language;
  code: string;
  entrypoint: string;
  visibleTests: TestCase[];
  hiddenTests: TestCase[];
};
export type TestResult = {
  testId: string;
  hidden: boolean;
  outcome: "passed" | "failed" | "error" | "timed_out" | "not_run";
  actual?: Json;
  error?: string;
  durationMs?: number;
};
export type RunResult = {
  status: RunStatus;
  tests: TestResult[];
  output: string;
  durationMs: number;
};
