import type { Hocuspocus } from "@hocuspocus/server";
import { ROOM_CHANNEL, roomEventSchema } from "@shellby/core/room-events";
import { type SyncPass, verifySyncPass } from "@shellby/core/sync-pass";
import { db } from "@shellby/db/client";
import { eq } from "@shellby/db/orm";
import { rooms } from "@shellby/db/schema";
import { Redis } from "ioredis";
import type { Logger } from "pino";

export const documentName = (roomId: string) => `room:${roomId}`;
export const roomIdOf = (document: string) => document.slice("room:".length);

/** Checks a pass against the room it opens and the database as it is now. Throws to refuse. */
export async function admit(token: string, document: string, secret: string) {
  const pass = verifySyncPass(token, secret);
  if (!pass || documentName(pass.roomId) !== document) throw new Error("Not allowed");
  const rights = rightsOf(pass, await readRoom(pass.roomId));
  if (!rights) throw new Error("Not allowed");
  return { pass, ...rights };
}

type RoomState = { status: string; session: string | null };

async function readRoom(roomId: string): Promise<RoomState | undefined> {
  const [room] = await db
    .select({ status: rooms.status, session: rooms.candidateSessionHash })
    .from(rooms)
    .where(eq(rooms.id, roomId));
  return room;
}

function rightsOf(pass: SyncPass, room: RoomState | undefined) {
  if (!room) return null;
  if (pass.role === "candidate" && (!pass.session || !room.session?.startsWith(pass.session))) return null;
  return { readOnly: room.status === "ended" };
}

/**
 * Disconnects people whose rights changed after they joined. Their browsers reconnect, which
 * checks them again. Redis messages make this quick, and a regular check covers missed ones.
 */
export function followAccess(options: { server: Hocuspocus; redisUrl: string; recheckMs: number; log: Logger }) {
  const { server, redisUrl, recheckMs, log } = options;

  async function recheck(document: string) {
    const room = await readRoom(roomIdOf(document));
    for (const connection of server.documents.get(document)?.getConnections() ?? []) {
      const rights = rightsOf(connection.context as SyncPass, room);
      // Closes the socket because connection.close() only sends a message, after which
      // browsers don't reconnect.
      if (rights?.readOnly !== connection.readOnly) connection.webSocket.close(4205, "Access changed");
    }
  }
  const report = (error: Error) => log.error({ error: error.message }, "Access check failed");

  const redis = new Redis(redisUrl);
  redis.on("error", report);
  redis.on("message", (_, message) => {
    const { roomId } = roomEventSchema.parse(JSON.parse(message));
    void recheck(documentName(roomId)).catch(report);
  });
  void redis.subscribe(ROOM_CHANNEL).catch(report);

  const timer = setInterval(() => {
    for (const document of server.documents.keys()) void recheck(document).catch(report);
  }, recheckMs);

  return {
    close() {
      clearInterval(timer);
      redis.disconnect();
    },
  };
}
