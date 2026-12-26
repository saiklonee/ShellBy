import { db } from "@shellby/db/client";
import { and, eq, isNull } from "@shellby/db/orm";
import { questions, rooms } from "@shellby/db/schema";
import * as Y from "yjs";

/** Loads a room's document. The first time, it adds and saves the question's starter code. */
export async function loadDocument(roomId: string): Promise<Uint8Array> {
  const saved = await readDocument(roomId);
  if (saved) return saved;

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
  await db
    .update(rooms)
    .set({ ydoc: Y.encodeStateAsUpdate(document) })
    .where(and(eq(rooms.id, roomId), isNull(rooms.ydoc)));
  return (await readDocument(roomId))!;
}

export async function saveDocument(roomId: string, document: Y.Doc) {
  await db.update(rooms).set({ ydoc: Y.encodeStateAsUpdate(document) }).where(eq(rooms.id, roomId));
}

async function readDocument(roomId: string) {
  const [room] = await db.select({ ydoc: rooms.ydoc }).from(rooms).where(eq(rooms.id, roomId));
  return room?.ydoc ?? null;
}
