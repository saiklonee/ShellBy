import type { Language, RunStatus } from "@shellby/core/types";
import { db } from "@shellby/db/client";
import { asc, eq } from "@shellby/db/orm";
import { type RoomEvent, roomEvents, rooms, runs } from "@shellby/db/schema";

type Role = "interviewer" | "candidate";
/** `at` is in milliseconds. `seq` is null for runs and the end, which are saved in other tables. */
export type ReplayEvent = { at: number; seq: number | null } & (
  | { kind: "edit"; update: string }
  | { kind: "language"; language: Language }
  | { kind: "joined" | "left"; role: Role }
  | { kind: "run"; runId: string; status: RunStatus; requestedBy: Role }
  | { kind: "ended" }
);

/** Everything that happened in a room, in order. Null if the room is older than replays. For the interviewer only. */
export async function getReplay(roomId: string): Promise<ReplayEvent[] | null> {
  const saved = await db.select().from(roomEvents).where(eq(roomEvents.roomId, roomId)).orderBy(asc(roomEvents.seq));
  if (saved.length === 0) return null;
  const roomRuns = await db
    .select({ runId: runs.id, status: runs.status, requestedBy: runs.requestedBy, createdAt: runs.createdAt })
    .from(runs)
    .where(eq(runs.roomId, roomId));
  const [room] = await db.select({ endedAt: rooms.endedAt }).from(rooms).where(eq(rooms.id, roomId));

  // People can still open the room to read it. That isn't part of the interview.
  const ended = room?.endedAt ?? null;
  const during = saved.filter(({ at, kind }) => !ended || at <= ended || kind === "edit" || kind === "language");
  const events: ReplayEvent[] = during.map(({ at, seq, kind, payload }) => {
    return { at: at.getTime(), seq, ...({ kind, ...payload } as Flat<RoomEvent>) };
  });
  for (const { createdAt, ...run } of roomRuns) events.push({ at: createdAt.getTime(), seq: null, kind: "run", ...run });
  if (ended) events.push({ at: ended.getTime(), seq: null, kind: "ended" });
  return events.sort((a, b) => a.at - b.at || (a.seq ?? Infinity) - (b.seq ?? Infinity) || 0);
}

type Flat<E> = E extends { kind: infer K; payload: infer P } ? { kind: K } & P : never;
