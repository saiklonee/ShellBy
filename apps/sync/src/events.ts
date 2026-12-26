import { db } from "@shellby/db/client";
import { eq, max } from "@shellby/db/orm";
import { type RoomEvent, roomEvents } from "@shellby/db/schema";
import type { Logger } from "pino";
import * as Y from "yjs";

const BATCH_MS = 500;

type Recording = {
  document: Y.Doc;
  seq: number;
  updates: Uint8Array[];
  lastEditAt: Date;
  language: unknown;
  timer?: NodeJS.Timeout;
  /** Events of one room are saved one after another, so they keep their order. */
  saving: Promise<void>;
};

/** Saves what happens in each open room, so the interview can be replayed. */
export function recordRooms(log: Logger) {
  const recordings = new Map<string, Recording>();

  async function start(roomId: string, document: Y.Doc) {
    const [last] = await db.select({ seq: max(roomEvents.seq) }).from(roomEvents).where(eq(roomEvents.roomId, roomId));
    // The first event holds the starter code. A room without it is older than replays.
    if (!last?.seq) return;
    const recording: Recording = {
      document,
      seq: last.seq,
      updates: [],
      lastEditAt: new Date(),
      language: document.getMap("meta").get("language"),
      saving: Promise.resolve(),
    };
    recordings.set(roomId, recording);
    document.on("update", (update: Uint8Array) => {
      recording.updates.push(update);
      recording.lastEditAt = new Date();
      recording.timer ??= setTimeout(() => void flush(roomId).catch(report(roomId)), BATCH_MS);
    });
  }

  /** Saves waiting edits, then the given event. Rejects if the edits couldn't be saved. */
  function flush(roomId: string, event?: RoomEvent): Promise<void> {
    const recording = recordings.get(roomId);
    if (!recording) return Promise.resolve();
    const at = new Date();
    const saved = recording.saving.then(() => save(roomId, recording, event, at));
    recording.saving = saved.catch(() => {});
    return saved;
  }

  async function save(roomId: string, recording: Recording, event: RoomEvent | undefined, at: Date) {
    clearTimeout(recording.timer);
    recording.timer = undefined;
    const updates = recording.updates.splice(0);
    const language = recording.document.getMap("meta").get("language");
    const rows: (RoomEvent & { at: Date })[] = [];
    if (updates.length > 0) {
      const update = Buffer.from(Y.mergeUpdates(updates)).toString("base64");
      rows.push({ kind: "edit", payload: { update }, at: recording.lastEditAt });
      if (language !== recording.language && (language === "javascript" || language === "python")) {
        rows.push({ kind: "language", payload: { language }, at: recording.lastEditAt });
      }
    }
    if (event) rows.push({ ...event, at });
    if (rows.length === 0) return;
    try {
      await db.insert(roomEvents).values(rows.map((row, i) => ({ ...row, roomId, seq: recording.seq + 1 + i })));
      recording.seq += rows.length;
      recording.language = language;
    } catch (error) {
      if (isMissingRoom(error)) return void recordings.delete(roomId); // deleted while people were in it
      recording.updates.unshift(...updates); // saved again with the next batch
      throw error;
    }
  }

  const report = (roomId: string) => (error: Error) => log.error({ roomId, error: error.message }, "Replay event not saved");

  return {
    start,
    flush: (roomId: string) => flush(roomId),
    add: (roomId: string, event: RoomEvent) => void flush(roomId, event).catch(report(roomId)),
    async stop(roomId: string) {
      const recording = recordings.get(roomId);
      await recording?.saving;
      clearTimeout(recording?.timer);
      if (recordings.get(roomId) === recording) recordings.delete(roomId);
    },
  };
}

/** PostgreSQL's code for a reference to something that doesn't exist. */
const isMissingRoom = (error: unknown) =>
  error instanceof Error && (error.cause as { code?: string } | undefined)?.code === "23503";
