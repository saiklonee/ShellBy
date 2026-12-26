"use client";

import { useState } from "react";
import type { Explanation } from "../lib/ai/explain.ts";
import type { FollowUp } from "../lib/ai/follow-ups.ts";
import type { Evidence } from "../lib/ai/interview.ts";
import type { Summary } from "../lib/ai/summary.ts";
import type { RunView } from "../lib/run-view.ts";

type Answer =
  | { kind: "explain"; runId: string; value: Explanation }
  | { kind: "follow-ups"; value: FollowUp[] }
  | { kind: "summary"; value: Summary };
type Ask = { kind: "explain"; runId: string } | { kind: "follow-ups" } | { kind: "summary" };
type Props = { roomId: string; run: RunView | null; ended: boolean; inReplay: boolean };

/** For the interviewer only. Nothing is sent to the AI until a button is pressed. */
export function Copilot({ roomId, run, ended, inReplay }: Props) {
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const finished = run && run.status !== "queued" && run.status !== "running";

  async function ask(request: Ask) {
    setBusy(true);
    setError(null);
    setAnswer(null);
    try {
      const response = await fetch(`/api/rooms/${roomId}/copilot`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });
      const value = await response.json();
      if (response.ok) setAnswer({ ...request, value } as Answer);
      else setError(value.error);
    } catch {
      setError("The AI didn't answer. Check your connection, then try again.");
    }
    setBusy(false);
  }

  return (
    <section aria-label="Copilot" className="mt-8 border-t border-line pt-5 leading-normal">
      <h2 className="text-lg">Copilot</h2>
      <p className="mt-1 text-sm text-muted">Only you see this. It sends the code and results to an AI, without the candidate&apos;s name.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button className="button button-small" disabled={busy || !finished} onClick={() => ask({ kind: "explain", runId: run!.id })}>
          Explain {inReplay ? "this run" : "the last run"}
        </button>
        <button className="button button-small" disabled={busy} onClick={() => ask({ kind: "follow-ups" })}>
          Suggest follow-ups
        </button>
        {ended && (
          <button className="button button-small" disabled={busy} onClick={() => ask({ kind: "summary" })}>
            Summarise the interview
          </button>
        )}
      </div>
      <div aria-live="polite" className="mt-4 grid gap-3 wrap-anywhere">
        {busy && <p className="text-muted">Asking the AI. This can take a minute.</p>}
        {error && <p className="text-fail">{error}</p>}
        {answer && <p className="font-medium">AI can be wrong. Check the linked moments.</p>}
        {answer?.kind === "explain" && (
          <ExplanationView value={answer.value} href={momentLink(roomId, inReplay, answer)} inReplay={inReplay} />
        )}
        {answer?.kind === "follow-ups" && (
          <Points
            empty="The AI had no follow-up questions with real evidence."
            points={answer.value.map(({ question, why, evidence }) => ({ title: question, text: why, evidence }))}
            {...{ roomId, inReplay }}
          />
        )}
        {answer?.kind === "summary" && (
          <>
            <Points
              empty="The AI had no points with real evidence."
              points={answer.value.points.map(({ area, text, evidence }) => ({ title: area, text, evidence }))}
              {...{ roomId, inReplay }}
            />
            <List title="Not observed" items={answer.value.notObserved} />
          </>
        )}
      </div>
    </section>
  );
}

function ExplanationView({ value, href, inReplay }: { value: Explanation; href: string; inReplay: boolean }) {
  const parts = [
    ["What happened", value.whatHappened],
    ["Likely cause", value.likelyCause],
    ["Time", value.timeComplexity],
    ["Space", value.spaceComplexity],
  ];
  return (
    <>
      <dl className="grid gap-3">
        {parts.map(([label, text]) => (
          <div key={label}>
            <dt className="text-sm text-muted">{label}</dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
      <List title="Not certain" items={value.uncertain} />
      <p>
        <MomentLink href={href} inReplay={inReplay} text="See this run" />
      </p>
    </>
  );
}

type PointsProps = {
  points: { title: string; text: string; evidence: Evidence[] }[];
  empty: string;
  roomId: string;
  inReplay: boolean;
};

function Points({ points, empty, roomId, inReplay }: PointsProps) {
  if (points.length === 0) return <p className="text-muted">{empty}</p>;
  return (
    <ol className="grid gap-4">
      {points.map(({ title, text, evidence }, i) => (
        <li key={i}>
          <p className="font-medium">{title}</p>
          <p>{text}</p>
          <p className="mt-1 flex flex-wrap gap-x-3 text-sm">
            {evidence.map((moment, j) => (
              <MomentLink key={j} href={momentLink(roomId, inReplay, moment)} inReplay={inReplay} text={`Moment ${j + 1}`} />
            ))}
          </p>
        </li>
      ))}
    </ol>
  );
}

function List({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <p className="text-sm text-muted">{title}</p>
      <ul className="list-disc pl-5">
        {items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

/** In the room it opens a new tab, so nobody leaves an interview by accident. */
const MomentLink = ({ href, inReplay, text }: { href: string; inReplay: boolean; text: string }) => (
  <a className="link" href={href} target={inReplay ? undefined : "_blank"}>
    {text}
    {!inReplay && <span className="sr-only"> (opens in a new tab)</span>}
  </a>
);

const momentLink = (roomId: string, inReplay: boolean, moment: { runId: string } | { eventSeq: number }) =>
  `${inReplay ? "" : `/rooms/${roomId}/replay`}#${"runId" in moment ? `run-${moment.runId}` : `event-${moment.eventSeq}`}`;
