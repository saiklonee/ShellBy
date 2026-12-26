import type { Hocuspocus } from "@hocuspocus/server";
import { type SyncPass, verifySyncPass } from "@shellby/core/sync-pass";
import { db } from "@shellby/db/client";
import { eq } from "@shellby/db/orm";
import { rooms } from "@shellby/db/schema";

export const documentName = (roomId: string) => `room:${roomId}`;
export const roomIdOf = (document: string) => document.slice("room:".length);

/** Checks a pass against the room it opens and the database as it is now. Throws to refuse. */
export async function admit(token: string, document: string, secret: string): Promise<{ pass: SyncPass; readOnly: boolean }> {
  const pass = verifySyncPass(token, secret);
  if (!pass || documentName(pass.roomId) !== document) throw new Error("Not allowed");
  const [room] = await db
    .select({ status: rooms.status, session: rooms.candidateSessionHash })
    .from(rooms)
    .where(eq(rooms.id, pass.roomId));
  if (!room) throw new Error("Not allowed");
  if (pass.role === "candidate" && (!pass.session || !room.session?.startsWith(pass.session))) {
    throw new Error("Not allowed");
  }
  return { pass, readOnly: room.status === "ended" };
}

/**
 * Makes everyone reconnect, which checks their access again. This closes the sockets because
 * closeConnections() only sends a message, after which browsers stay but don't reconnect.
 */
export function reconnectRoom(server: Hocuspocus, roomId: string) {
  server.documents.get(documentName(roomId))?.connections.forEach((_, connection) => {
    connection.webSocket.close(4205, "Access changed");
  });
}
