"use client";

import type { Language } from "@shellby/core/types";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { endRoomAction } from "../../app/actions.ts";
import { Copilot } from "../copilot.tsx";
import { Logo } from "../logo.tsx";
import { Editor } from "./editor.tsx";
import { Results } from "./results.tsx";
import { useRoom } from "./use-room.ts";
import { useRun } from "./use-run.ts";

export type RoomProps = {
  roomId: string;
  role: "interviewer" | "candidate";
  name: string;
  title: string;
  prompt: string;
  ended: boolean;
  startedAt: number | null;
  endedAt: number | null;
  syncUrl: string;
  /** Only ever true for the interviewer. */
  copilot: boolean;
};

const TABS = ["Question", "Code", "Results"] as const;

export function Room(props: RoomProps) {
  const { run, busy, error, start, onMessage } = useRun(props.roomId);
  const { provider, synced, online, language, people } = useRoom({ ...props, onMessage });
  // Narrow screens show one part at a time. Wide screens show all three.
  const [tab, setTab] = useState<(typeof TABS)[number]>("Code");
  const shown = (name: (typeof TABS)[number]) => (tab === name ? "" : "max-wide:hidden");

  // An interviewer can open the room first. The candidate joining starts the clock on the server.
  const router = useRouter();
  const missedStart = !props.startedAt && people.some((person) => person.role === "candidate");
  useEffect(() => {
    if (missedStart) router.refresh();
  }, [missedStart, router]);

  function runTests() {
    setTab("Results");
    void start(language, provider!.document.getText(`code:${language}`).toString());
  }

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-1 border-b border-line px-4 py-2">
        <Logo />
        <h1 className="font-medium">{props.title}</h1>
        <Timer startedAt={props.startedAt} endedAt={props.endedAt} />
        <p className="ml-auto text-muted" aria-label="People in the room" role="group">
          {people.map((person) => person.name).join(", ")}
        </p>
        {props.role === "interviewer" && !props.ended && <EndButton roomId={props.roomId} />}
      </header>
      {props.ended ? (
        <p role="status" className="bg-ink px-4 py-2 text-bg">
          This interview has ended. The code can be read but not changed.{" "}
          {props.role === "interviewer" && (
            <Link className="underline underline-offset-4" href={`/rooms/${props.roomId}/replay`}>
              Watch the replay
            </Link>
          )}
        </p>
      ) : (
        !online && (
          <p role="status" className="bg-ink px-4 py-2 text-bg">
            Reconnecting. Your changes are kept on this page.
          </p>
        )
      )}
      <nav aria-label="Parts of the room" className="flex gap-6 border-b border-line px-4 wide:hidden">
        {TABS.map((name) => (
          <button key={name} className="tab" aria-pressed={tab === name} onClick={() => setTab(name)}>
            {name}
          </button>
        ))}
      </nav>
      <main className="grid min-h-0 grow grid-cols-1 grid-rows-1 wide:grid-cols-[minmax(280px,2fr)_5fr] wide:grid-rows-[3fr_2fr]">
        <section
          aria-label="Question"
          tabIndex={0}
          className={`overflow-auto p-6 leading-relaxed wide:row-span-2 ${shown("Question")}`}
        >
          <p className="whitespace-pre-wrap">{props.prompt}</p>
          {props.copilot && <Copilot roomId={props.roomId} run={run} ended={props.ended} inReplay={false} />}
        </section>
        <section aria-label="Code" className={`dark-area flex min-h-0 min-w-0 flex-col ${shown("Code")}`}>
          <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-2">
            <select
              aria-label="Language"
              className="cursor-pointer rounded-card border border-line bg-surface px-2 py-1.5 text-sm disabled:cursor-default"
              value={language}
              disabled={!synced || props.ended}
              onChange={(event) => provider?.document.getMap("meta").set("language", event.target.value as Language)}
            >
              <option value="javascript">JavaScript</option>
              <option value="python">Python</option>
            </select>
            <button
              className="button button-main button-small"
              disabled={!provider || !synced || !online || busy || props.ended}
              onClick={runTests}
            >
              Run tests
            </button>
          </div>
          <div className="min-h-0 grow">
            {provider && synced ? (
              <Editor
                provider={provider}
                language={language}
                readOnly={props.ended}
                people={people.filter((person) => person.id !== provider.document.clientID)}
              />
            ) : (
              <p className="p-5 text-muted">Loading the code</p>
            )}
          </div>
        </section>
        <Results run={run} error={error} className={`dark-area border-t border-line ${shown("Results")}`} />
      </main>
    </div>
  );
}

function EndButton({ roomId }: { roomId: string }) {
  const [state, setState] = useState<"ready" | "ending" | "failed">("ready");
  async function end() {
    if (!window.confirm("End this interview? Nobody can change or run the code after this.")) return;
    setState("ending");
    try {
      await endRoomAction(roomId);
      window.location.reload();
    } catch {
      setState("failed");
    }
  }
  return (
    <>
      <button className="button button-small" disabled={state === "ending"} onClick={end}>
        End interview
      </button>
      {state === "failed" && (
        <p role="alert" className="text-fail">
          The interview didn&apos;t end. Please try again.
        </p>
      )}
    </>
  );
}

function Timer({ startedAt, endedAt }: { startedAt: number | null; endedAt: number | null }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, []);
  if (!startedAt) return <span className="text-muted">Not started</span>;
  const seconds = Math.max(0, Math.floor(((endedAt ?? now) - startedAt) / 1000));
  const parts = [seconds / 3600, (seconds / 60) % 60, seconds % 60];
  return (
    <span className="font-mono text-sm text-muted" role="timer" aria-label="Interview time">
      {parts.map((part) => String(Math.floor(part)).padStart(2, "0")).join(":")}
    </span>
  );
}
