import type { Json, RunStatus } from "@shellby/core/types";
import type { RunView, TestView } from "../../lib/run-view.ts";

const MESSAGES: Record<RunStatus, string> = {
  queued: "Waiting for a free runner",
  running: "Running your code",
  passed: "All tests passed",
  failed: "Some tests failed",
  runtime_error: "Your code stopped with an error",
  timed_out: "Stopped after 5 seconds. Check for an endless loop.",
  memory_limit: "Stopped after using 256 MB of memory",
  output_limit: "Stopped because it printed too much",
  internal_error: "Shellby had a problem. Your code is safe, so try again.",
};
const OUTCOMES: Record<TestView["outcome"], string> = {
  passed: "Passed",
  failed: "Failed",
  error: "Error",
  timed_out: "Ran out of time",
  not_run: "Not run",
};

export function Results({ run, error }: { run: RunView | null; error?: string }) {
  const waiting = run?.status === "queued" || run?.status === "running";
  const color = !run || waiting ? "" : run.status === "passed" ? "text-pass" : "text-fail";
  return (
    <section aria-label="Results" className="h-2/5 overflow-auto border-t border-line bg-surface p-4">
      {error && (
        <p role="alert" className="mb-2 text-fail">
          {error}
        </p>
      )}
      <p role="status" className={`font-medium ${color}`}>
        {run ? MESSAGES[run.status] : "Run the tests to see results here."}
      </p>
      {run && run.tests.length > 0 && (
        <ul className="mt-3 grid gap-2">
          {run.tests.map((test, index) => (
            <Test key={index} test={test} number={index + 1} />
          ))}
        </ul>
      )}
      {run?.output && (
        <>
          <h2 className="mt-4 font-medium">Printed output</h2>
          <pre className="mt-1 font-mono text-sm wrap-anywhere whitespace-pre-wrap">{run.output}</pre>
        </>
      )}
    </section>
  );
}

function Test({ test, number }: { test: TestView; number: number }) {
  const details = [
    ["Input", test.input?.map(show).join(", ")],
    ["Expected", show(test.expected)],
    ["Your code returned", show(test.actual)],
    ["Error", test.error],
  ].filter((detail): detail is [string, string] => detail[1] !== undefined);
  return (
    <li className="rounded-card border border-line p-3">
      <p>
        {test.hidden ? "Hidden test" : "Test"} {number}:{" "}
        <span className={test.outcome === "passed" ? "text-pass" : "text-fail"}>{OUTCOMES[test.outcome]}</span>
        {test.durationMs !== undefined && <span className="text-muted"> in {Math.round(test.durationMs)} ms</span>}
      </p>
      {test.outcome !== "passed" && details.length > 0 && (
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 font-mono text-sm">
          {details.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="font-sans text-muted">{label}</dt>
              <dd className="max-h-32 overflow-auto wrap-anywhere whitespace-pre-wrap">{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </li>
  );
}

const show = (value: Json | undefined) => (value === undefined ? undefined : JSON.stringify(value));
