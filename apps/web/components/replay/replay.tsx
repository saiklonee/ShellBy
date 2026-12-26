"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { createPlayer } from "../../lib/player.ts";
import type { ReplayEvent } from "../../lib/replay.ts";
import type { RunView } from "../../lib/run-view.ts";
import { Copilot } from "../copilot.tsx";
import { Loading } from "../loading.tsx";
import { Logo } from "../logo.tsx";
import { CodeView } from "../room/editor.tsx";
import { Results, RUN_MESSAGES } from "../room/results.tsx";

const SPEEDS = [1, 4, 8];
const TICK_MS = 100;

type Props = { roomId: string; title: string; candidateName: string; copilot: boolean };

export function Replay(props: Props) {
  const [events, setEvents] = useState<ReplayEvent[] | null | "loading" | "failed">("loading");
  useEffect(() => {
    fetch(`/api/rooms/${props.roomId}/replay`)
      .then(async (response) => setEvents(response.ok ? await response.json() : "failed"))
      .catch(() => setEvents("failed"));
  }, [props.roomId]);

  if (events === "loading") return <Loading text="Opening the replay" />;
  return (
    <div className="flex min-h-dvh flex-col wide:h-dvh">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-1 border-b border-line px-4 py-2">
        <Logo />
        <h1 className="font-medium">
          {props.title} with {props.candidateName}
        </h1>
        <Link className="link ml-auto" href={`/rooms/${props.roomId}/scorecard`}>
          Scorecard
        </Link>
        <Link className="link" href={`/rooms/${props.roomId}`}>
          Open room
        </Link>
      </header>
      {Array.isArray(events) ? (
        <Player {...props} events={events} />
      ) : (
        <main className="m-auto max-w-md p-6 text-center text-muted">
          {events === null
            ? "No replay was saved for this interview."
            : "The replay didn't load. Check your connection, then open this page again."}
        </main>
      )}
    </div>
  );
}

function Player({ events, candidateName, roomId, copilot }: Props & { events: ReplayEvent[] }) {
  const start = events[0]!.at;
  const length = Math.max(1, events.at(-1)!.at - start);
  const player = useMemo(() => createPlayer(events), [events]);
  const [time, setTime] = useState(() => linkedTime(events) ?? 0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const { code, language } = useMemo(() => player.seek(start + time), [player, start, time]);
  const run = useRunAt(events, start + time);

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => setTime((now) => Math.min(length, now + TICK_MS * speed)), TICK_MS);
    return () => clearInterval(timer);
  }, [playing, speed, length]);

  // Links to a moment, such as #event-12, also work while the page is open.
  useEffect(() => {
    const follow = () => {
      const linked = linkedTime(events);
      if (linked === null) return;
      // Forget the link, so clicking the same one again jumps again.
      window.history.replaceState(null, "", window.location.pathname);
      setPlaying(false);
      setTime(linked);
    };
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, [events]);

  const running = playing && time < length;
  function togglePlay() {
    if (time >= length) setTime(0);
    setPlaying(!running);
  }
  function jump(to: number) {
    setPlaying(false);
    setTime(to);
  }
  const moments = events.filter((event) => event.kind !== "edit");

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-4 py-3">
        <button className="button button-main button-small w-20" onClick={togglePlay}>
          {running ? "Pause" : "Play"}
        </button>
        <div role="group" aria-label="Speed" className="flex gap-3">
          {SPEEDS.map((value) => (
            <button key={value} className="tab py-1" aria-pressed={speed === value} onClick={() => setSpeed(value)}>
              {value}x
            </button>
          ))}
        </div>
        <div className="relative min-w-52 grow">
          <input
            type="range"
            aria-label="Time"
            aria-valuetext={clock(time)}
            className="block w-full cursor-pointer accent-accent"
            min={0}
            max={length}
            step={TICK_MS}
            value={time}
            onChange={(event) => jump(Number(event.target.value))}
          />
          {/* The list of moments says the same in words. The 8px match half of the slider's handle. */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-2 top-full h-1.5">
            {events.map(
              (event, i) =>
                event.kind === "run" && (
                  <span
                    key={i}
                    className={`absolute h-full w-0.5 ${event.status === "passed" ? "bg-pass" : "bg-fail"}`}
                    style={{ left: `${((event.at - start) / length) * 100}%` }}
                  />
                ),
            )}
          </div>
        </div>
        <span className="font-mono text-sm text-muted">
          {clock(time)} / {clock(length)}
        </span>
      </div>
      <main className="grid min-h-0 grow wide:grid-cols-[minmax(240px,1fr)_3fr] wide:grid-rows-[3fr_2fr]">
        <section aria-label="Moments" className="order-last overflow-auto p-3 wide:order-none wide:row-span-2">
          <ul>
            {moments.map((event, i) => (
              <li key={i}>
                <button
                  className="flex w-full cursor-pointer gap-3 rounded-card px-3 py-2 text-left hover:bg-surface aria-[current=true]:bg-surface"
                  aria-current={event === moments.findLast(({ at }) => at <= start + time)}
                  onClick={() => jump(event.at - start)}
                >
                  <span className="pt-0.5 font-mono text-sm text-muted">{clock(event.at - start)}</span>
                  {describe(event, candidateName)}
                </button>
              </li>
            ))}
          </ul>
          {copilot && (
            <div className="px-3">
              <Copilot roomId={roomId} run={run} ended={events.some(({ kind }) => kind === "ended")} inReplay />
            </div>
          )}
        </section>
        <section aria-label="Code" className="dark-area h-[60dvh] min-w-0 wide:h-auto">
          <CodeView code={code} language={language} />
        </section>
        <Results run={run} className="dark-area h-[50dvh] border-t border-line wide:h-auto" />
      </main>
    </>
  );
}

/** The result of the last run at this moment. */
function useRunAt(events: ReplayEvent[], at: number) {
  const id = events.findLast((event) => event.kind === "run" && event.at <= at) as { runId?: string } | undefined;
  const runId = id?.runId;
  const [loaded, setLoaded] = useState<Record<string, RunView>>({});
  const missing = runId !== undefined && !loaded[runId];
  useEffect(() => {
    if (!missing) return;
    fetch(`/api/runs/${runId}`)
      .then(async (response) => {
        if (!response.ok) return;
        const run: RunView = await response.json();
        setLoaded((all) => ({ ...all, [run.id]: run }));
      })
      .catch(() => {});
  }, [missing, runId]);
  return runId === undefined ? null : (loaded[runId] ?? null);
}

/** The time of the moment named in the address: #event-<seq> or #run-<id>. */
function linkedTime(events: ReplayEvent[]) {
  const hash = window.location.hash.slice(1);
  const event = events.find((e) => (e.kind === "run" ? hash === `run-${e.runId}` : e.seq !== null && hash === `event-${e.seq}`));
  return event ? event.at - events[0]!.at : null;
}

function describe(event: ReplayEvent, candidateName: string) {
  const who = (role: "interviewer" | "candidate") => (role === "candidate" ? candidateName : "Interviewer");
  switch (event.kind) {
    case "joined":
      return `${who(event.role)} joined`;
    case "left":
      return `${who(event.role)} left`;
    case "language":
      return `Changed to ${event.language === "python" ? "Python" : "JavaScript"}`;
    case "run":
      return `Run: ${RUN_MESSAGES[event.status]}`;
    case "ended":
      return "Interview ended";
    default:
      return "Edit";
  }
}

function clock(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return [seconds / 3600, (seconds / 60) % 60, seconds % 60].map((part) => String(Math.floor(part)).padStart(2, "0")).join(":");
}
