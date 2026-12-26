import type { Json, RunStatus } from "@shellby/core/types";
import { useState } from "react";
import type { RunView, TestView } from "../../lib/run-view.ts";
import { moodOf, Peek } from "../peek.tsx";

export const RUN_MESSAGES: Record<RunStatus, string> = {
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
  passed: "Pass",
  failed: "Fail",
  error: "Error",
  timed_out: "Ran out of time",
  not_run: "Not run",
};

export function Results({ run, error, className }: { run: RunView | null; error?: string; className: string }) {
  const [tab, setTab] = useState<"Tests" | "Output">("Tests");
  return (
    <section aria-label="Results" className={`flex min-h-0 min-w-0 flex-col ${className}`}>
      <div className="flex flex-wrap items-center gap-x-6 border-b border-line px-4">
        {(["Tests", "Output"] as const).map((name) => (
          <button key={name} className="tab" aria-pressed={tab === name} onClick={() => setTab(name)}>
            {name}
          </button>
        ))}
        <div className="ml-auto flex items-center gap-2 py-2">
          <p role="status">{run ? RUN_MESSAGES[run.status] : "Not run yet"}</p>
          <Peek mood={run ? moodOf(run.status) : "idle"} size={26} onDark />
        </div>
      </div>
      <div tabIndex={0} role="group" aria-label={tab} className="min-h-0 grow overflow-auto px-4 py-3">
        {error && (
          <p role="alert" className="mb-2 text-fail">
            {error}
          </p>
        )}
        {tab === "Tests" ? <Tests run={run} /> : <Output run={run} />}
      </div>
    </section>
  );
}

function Tests({ run }: { run: RunView | null }) {
  if (!run) return <p className="text-muted">Run the tests to see results here.</p>;
  let hidden = 0;
  let visible = 0;
  return (
    <ul className="divide-y divide-line">
      {run.tests.map((test, index) => (
        <Test key={index} test={test} name={test.hidden ? `Hidden test ${++hidden}` : `Test ${++visible}`} />
      ))}
    </ul>
  );
}

function Output({ run }: { run: RunView | null }) {
  if (!run?.output) return <p className="text-muted">Anything your code prints appears here.</p>;
  return <pre className="font-mono text-sm wrap-anywhere whitespace-pre-wrap">{run.output}</pre>;
}

function Test({ test, name }: { test: TestView; name: string }) {
  const details = [
    ["Input", test.input?.map(show).join(", ")],
    ["Expected", show(test.expected)],
    ["Returned", show(test.actual)],
    ["Error", test.error],
  ].filter((detail): detail is [string, string] => detail[1] !== undefined);
  return (
    <li className="py-2.5">
      <p className="flex flex-wrap gap-x-4">
        <span className={`min-w-10 font-medium ${test.outcome === "passed" ? "text-pass" : "text-fail"}`}>
          {OUTCOMES[test.outcome]}
        </span>
        <span>{name}</span>
        {test.durationMs !== undefined && <span className="text-muted">{Math.round(test.durationMs)} ms</span>}
      </p>
      {test.outcome !== "passed" && details.length > 0 && (
        <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 text-sm">
          {details.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-muted">{label}</dt>
              <dd tabIndex={0} className="max-h-32 overflow-auto font-mono wrap-anywhere whitespace-pre-wrap">{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </li>
  );
}

const show = (value: Json | undefined) => (value === undefined ? undefined : JSON.stringify(value));
