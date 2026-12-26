import { db } from "@shellby/db/client";
import { asc, eq } from "@shellby/db/orm";
import { questions, rooms, runs } from "@shellby/db/schema";
import { z } from "zod";
import { createPlayer } from "../player.ts";
import { getReplay, type ReplayEvent } from "../replay.ts";
import { toRunView } from "../run-view.ts";

type Run = typeof runs.$inferSelect;
type Question = Pick<typeof questions.$inferSelect, "title" | "prompt" | "tests">;
/** What the AI may be told about. It has no names in it. */
export type Interview = { question: Question; runs: Run[]; events: ReplayEvent[] };

export async function loadInterview(roomId: string): Promise<Interview> {
  const [found] = await db
    .select({ question: { title: questions.title, prompt: questions.prompt, tests: questions.tests } })
    .from(rooms)
    .innerJoin(questions, eq(questions.id, rooms.questionId))
    .where(eq(rooms.id, roomId));
  if (!found) throw new Error("Room not found");
  const roomRuns = await db.select().from(runs).where(eq(runs.roomId, roomId)).orderBy(asc(runs.createdAt));
  return { question: found.question, runs: roomRuns, events: (await getReplay(roomId)) ?? [] };
}

export const evidenceSchema = z.union([z.object({ eventSeq: z.int() }), z.object({ runId: z.string() })]);
export type Evidence = z.infer<typeof evidenceSchema>;

export const describeQuestion = ({ title, prompt }: Question) => ({ title, prompt });

export function describeRun(run: Run, question: Question) {
  const { status, language, output, tests } = toRunView(run, question.tests, "interviewer");
  return {
    startedBy: run.requestedBy,
    language,
    code: run.code,
    status,
    printed: cut(output, 2_000),
    tests: tests.map(({ hidden, outcome, input, expected, actual, error }) =>
      outcome === "passed"
        ? { hidden, outcome }
        : { hidden, outcome, input: short(input), expected: short(expected), returned: short(actual), error: error && cut(error, 500) },
    ),
  };
}

/** The whole interview in order, and a check for which evidence really is in it. */
export function describeInterview({ question, runs: roomRuns, events }: Interview) {
  const start = events[0]?.at ?? roomRuns[0]?.createdAt.getTime() ?? 0;
  const player = createPlayer(events);
  const moments: Record<string, unknown>[] = [];
  const seqs = new Set<number>();
  let shown: string | undefined;

  events.forEach((event, i) => {
    const time = clock(event.at - start);
    if (event.kind === "run") {
      const run = roomRuns.find(({ id }) => id === event.runId);
      if (!run) return;
      moments.push({ time, runId: run.id, run: describeRun(run, question) });
      shown = run.code;
    } else if (event.kind === "edit") {
      // The code once a minute is enough to follow the work. Every keystroke would only cost more.
      const next = events.slice(i + 1).find(({ kind }) => kind === "edit");
      if (i > 0 && next && minute(next.at - start) === minute(event.at - start)) return;
      const { code } = player.seek(event.at);
      if (code === shown) return;
      moments.push({ time, eventSeq: event.seq, codeNow: code });
      seqs.add(event.seq!);
      shown = code;
    } else if (event.kind !== "ended") {
      const what = event.kind === "language" ? `language changed to ${event.language}` : `the ${event.role} ${event.kind}`;
      moments.push({ time, eventSeq: event.seq, what });
      seqs.add(event.seq!);
    }
  });

  const runIds = new Set(events.flatMap((event) => (event.kind === "run" ? [event.runId] : [])));
  const exists = (evidence: Evidence) =>
    "runId" in evidence ? runIds.has(evidence.runId) : seqs.has(evidence.eventSeq);
  return { data: { question: describeQuestion(question), moments }, exists };
}

/** Removes evidence that doesn't exist, then points that have none left. */
export const keepTrue = <Point extends { evidence: Evidence[] }>(points: Point[], exists: (evidence: Evidence) => boolean) =>
  points
    .map((point) => ({ ...point, evidence: point.evidence.filter(exists) }))
    .filter(({ evidence }) => evidence.length > 0);

const minute = (ms: number) => Math.floor(ms / 60_000);
const clock = (ms: number) => `${minute(ms)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;
/** Says how much is missing, so the AI doesn't take a part for the whole. */
const cut = (text: string, length: number) =>
  text.length <= length ? text : `${text.slice(0, length)} [${text.length - length} more characters not shown]`;
const short = (value: unknown) => (value === undefined ? undefined : cut(JSON.stringify(value), 500));
