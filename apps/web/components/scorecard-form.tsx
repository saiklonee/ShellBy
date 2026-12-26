"use client";

import { SCORE_AREAS, type ScoreArea, type Scorecard } from "@shellby/core/schemas";
import { useEffect, useRef, useState } from "react";

const SCORES = ["Weak", "Mixed", "Good", "Strong"];
const AREAS = Object.entries(SCORE_AREAS) as [ScoreArea, string][];
type Draft = { ratings: Partial<Record<ScoreArea, { score?: number; reason: string }>>; notes: string };
const MESSAGES = { saved: "Saved", saving: "Saving", failed: "Not saved. Check your connection. Your next change tries again." };

/** Saves by itself. A rating is saved once it has a reason. */
export function ScorecardForm({ roomId, saved }: { roomId: string; saved: Scorecard }) {
  const [draft, setDraft] = useState<Draft>(saved);
  const [state, setState] = useState<keyof typeof MESSAGES>("saved");
  const timer = useRef<number>(undefined);
  const saving = useRef(Promise.resolve());

  useEffect(() => {
    if (state === "saved") return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [state]);

  function change(next: Draft) {
    setDraft(next);
    setState("saving");
    window.clearTimeout(timer.current);
    // One save at a time, so an older one can't arrive last.
    const thisTimer = window.setTimeout(() => {
      saving.current = saving.current.then(async () => {
        const ok = await save(roomId, next);
        if (timer.current === thisTimer) setState(ok ? "saved" : "failed");
      });
    }, 600);
    timer.current = thisTimer;
  }
  const rate = (area: ScoreArea, part: { score?: number; reason?: string }) =>
    change({ ...draft, ratings: { ...draft.ratings, [area]: { reason: "", ...draft.ratings[area], ...part } } });

  return (
    <form className="grid gap-4" onSubmit={(event) => event.preventDefault()}>
      {AREAS.map(([area, label]) => {
        const rating = draft.ratings[area];
        const unfinished = rating?.score && !rating.reason.trim();
        return (
          <fieldset key={area} className="card min-w-0">
            <legend className="float-left mb-3 w-full text-lg font-semibold tracking-tight">{label}</legend>
            <div className="clear-both flex flex-wrap gap-2">
              {SCORES.map((name, i) => (
                <label
                  key={name}
                  className="button button-small has-checked:border-ink has-checked:bg-ink has-checked:text-bg has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent"
                >
                  <input
                    type="radio"
                    className="sr-only"
                    name={area}
                    checked={rating?.score === i + 1}
                    onChange={() => rate(area, { score: i + 1 })}
                  />
                  {i + 1} {name}
                </label>
              ))}
            </div>
            <label className="mt-4 block">
              <span className="mb-1 block text-muted">Reason</span>
              <textarea
                className="field"
                rows={2}
                maxLength={2_000}
                value={rating?.reason ?? ""}
                aria-describedby={unfinished ? `${area}-hint` : undefined}
                onChange={(event) => rate(area, { reason: event.target.value })}
              />
            </label>
            {unfinished && (
              <p id={`${area}-hint`} className="mt-1 text-fail">
                Write a reason to save this rating.
              </p>
            )}
          </fieldset>
        );
      })}
      <label className="card block">
        <span className="mb-3 block text-lg font-semibold tracking-tight">Notes</span>
        <textarea
          className="field"
          rows={5}
          maxLength={10_000}
          value={draft.notes}
          onChange={(event) => change({ ...draft, notes: event.target.value })}
        />
      </label>
      <p role="status" className={state === "failed" ? "text-fail" : "text-muted"}>
        {MESSAGES[state]}
      </p>
    </form>
  );
}

async function save(roomId: string, { ratings, notes }: Draft) {
  const finished = Object.entries(ratings).filter(([, rating]) => rating.score && rating.reason.trim());
  try {
    const response = await fetch(`/api/rooms/${roomId}/scorecard`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ratings: Object.fromEntries(finished), notes }),
    });
    return response.ok;
  } catch {
    return false;
  }
}
