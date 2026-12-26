import { db } from "@shellby/db/client";
import { and, asc, eq, isNull } from "@shellby/db/orm";
import { questions, roomEvents, rooms } from "@shellby/db/schema";
import * as Y from "yjs";

/** Loads a room's document. The first time, it adds and saves the question's starter code. */
export async function loadDocument(roomId: string): Promise<Uint8Array> {
  const saved = await readDocument(roomId);
  if (saved) return Y.mergeUpdates([saved, ...(await readEdits(roomId))]);

  const [question] = await db
    .select({ starterCode: questions.starterCode })
    .from(rooms)
    .innerJoin(questions, eq(questions.id, rooms.questionId))
    .where(eq(rooms.id, roomId));
  if (!question) throw new Error("Room not found");
  const document = new Y.Doc();
  document.transact(() => {
    document.getText("code:javascript").insert(0, question.starterCode.javascript);
    document.getText("code:python").insert(0, question.starterCode.python);
    document.getMap("meta").set("language", "javascript");
  });
  // Save before anyone sees it. If this were lost in a crash, the code would be added again
  // and merged with the copy that browsers still hold, showing it twice.
  const ydoc = Y.encodeStateAsUpdate(document);
  await db.transaction(async (tx) => {
    const added = await tx
      .update(rooms)
      .set({ ydoc })
      .where(and(eq(rooms.id, roomId), isNull(rooms.ydoc)))
      .returning({ id: rooms.id });
    if (added.length === 0) return;
    const payload = { update: Buffer.from(ydoc).toString("base64") };
    await tx.insert(roomEvents).values({ roomId, seq: 1, at: new Date(), kind: "edit", payload });
  });
  return (await readDocument(roomId))!;
}

export async function saveDocument(roomId: string, document: Y.Doc) {
  await db.update(rooms).set({ ydoc: Y.encodeStateAsUpdate(document) }).where(eq(rooms.id, roomId));
}

async function readDocument(roomId: string) {
  const [room] = await db.select({ ydoc: rooms.ydoc }).from(rooms).where(eq(rooms.id, roomId));
  return room?.ydoc ?? null;
}

/** Replay events are saved more often than the document, so after a crash they can hold newer edits. */
async function readEdits(roomId: string) {
  const edits = await db
    .select({ payload: roomEvents.payload })
    .from(roomEvents)
    .where(and(eq(roomEvents.roomId, roomId), eq(roomEvents.kind, "edit")))
    .orderBy(asc(roomEvents.seq));
  return edits.flatMap(({ payload }) => ("update" in payload ? [Buffer.from(payload.update, "base64")] : []));
}
