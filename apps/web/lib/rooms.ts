import { createHash, randomBytes } from "node:crypto";
import { user } from "@shellby/db/auth-schema";
import { db } from "@shellby/db/client";
import { and, eq, isNull, ne } from "@shellby/db/orm";
import { questions, rooms } from "@shellby/db/schema";
import { z } from "zod";
import { publishRoomEvent } from "./room-events.ts";

export type Access = { roomId: string; role: "interviewer" | "candidate"; name: string };
type OwnRoom = { roomId: string; interviewerId: string };

/** The message is written for the person using Shellby, so it can be shown as it is. */
export class RoomError extends Error {}

const DAY = 24 * 60 * 60 * 1000;
const uuid = z.uuid();
const nameSchema = z.string().trim().min(1).max(40).regex(/^\P{Cc}*$/u);

const newToken = () => randomBytes(32).toString("base64url");
const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const notFound = () => new RoomError("This room was not found.");
const badLink = () => new RoomError("This link doesn't work. Ask your interviewer for a new one.");

export async function createRoom(input: { interviewerId: string; questionId: string }) {
  const [question] = uuid.safeParse(input.questionId).success
    ? await db.select({ id: questions.id }).from(questions).where(eq(questions.id, input.questionId))
    : [];
  if (!question) throw new RoomError("Choose a question.");
  const inviteToken = newToken();
  const [room] = await db
    .insert(rooms)
    .values({ ...input, inviteHash: hash(inviteToken) })
    .returning({ id: rooms.id });
  return { roomId: room!.id, inviteToken };
}

/** Finds the room for a link that still works. Looking doesn't claim the candidate's place. */
export async function findInvite(inviteToken: string) {
  const [room] = await db.select().from(rooms).where(eq(rooms.inviteHash, hash(inviteToken)));
  return room && !isExpired(room) ? room : null;
}

export async function joinRoom(input: { inviteToken: string; name: string }) {
  const name = nameSchema.safeParse(input.name);
  if (!name.success) throw new RoomError("Enter a name of 1 to 40 characters.");
  const room = await findInvite(input.inviteToken);
  if (!room) throw badLink();
  if (room.status === "ended") throw new RoomError("This interview has ended.");

  const sessionToken = newToken();
  // The conditions make this safe when two people press Join together, or the link was just reset.
  const joined = await db
    .update(rooms)
    .set({
      candidateName: name.data,
      candidateSessionHash: hash(sessionToken),
      status: "live",
      startedAt: room.startedAt ?? new Date(),
    })
    .where(
      and(
        eq(rooms.id, room.id),
        eq(rooms.inviteHash, room.inviteHash),
        isNull(rooms.candidateSessionHash),
        ne(rooms.status, "ended"),
      ),
    )
    .returning({ id: rooms.id });
  if (joined.length === 0) throw new RoomError("This interview already has a candidate.");
  return { roomId: room.id, sessionToken };
}

export async function resetInvite({ roomId, interviewerId }: OwnRoom) {
  const inviteToken = newToken();
  const reset = await db
    .update(rooms)
    .set({ inviteHash: hash(inviteToken), invitedAt: new Date(), candidateSessionHash: null, candidateName: null })
    .where(and(ownedBy(roomId, interviewerId), ne(rooms.status, "ended")))
    .returning({ id: rooms.id });
  if (reset.length === 0) throw notFound();
  await publishRoomEvent({ type: "access-changed", roomId });
  return { inviteToken };
}

export async function endRoom({ roomId, interviewerId }: OwnRoom) {
  const [room] = await db.select({ id: rooms.id }).from(rooms).where(ownedBy(roomId, interviewerId));
  if (!room) throw notFound();
  await db
    .update(rooms)
    .set({ status: "ended", endedAt: new Date() })
    .where(and(eq(rooms.id, roomId), ne(rooms.status, "ended")));
  await publishRoomEvent({ type: "room-ended", roomId });
}

export async function deleteRoom({ roomId, interviewerId }: OwnRoom) {
  const deleted = await db.delete(rooms).where(ownedBy(roomId, interviewerId)).returning({ id: rooms.id });
  if (deleted.length === 0) throw notFound();
  await publishRoomEvent({ type: "access-changed", roomId });
}

/** Decides who someone is in a room from their sign-in or their candidate cookie. */
export async function resolveAccess(input: {
  roomId: string;
  userId?: string;
  sessionToken?: string;
}): Promise<Access | null> {
  const { roomId, userId, sessionToken } = input;
  if (!uuid.safeParse(roomId).success) return null;
  const [found] = await db
    .select({ room: rooms, interviewerName: user.name })
    .from(rooms)
    .innerJoin(user, eq(user.id, rooms.interviewerId))
    .where(eq(rooms.id, roomId));
  if (!found) return null;
  const { room, interviewerName } = found;
  if (userId === room.interviewerId) return { roomId, role: "interviewer", name: interviewerName };
  if (sessionToken && hash(sessionToken) === room.candidateSessionHash && !isExpired(room)) {
    return { roomId, role: "candidate", name: room.candidateName ?? "Candidate" };
  }
  return null;
}

function ownedBy(roomId: string, interviewerId: string) {
  if (!uuid.safeParse(roomId).success) throw notFound();
  return and(eq(rooms.id, roomId), eq(rooms.interviewerId, interviewerId));
}

function isExpired(room: typeof rooms.$inferSelect) {
  if (room.endedAt) return Date.now() > room.endedAt.getTime() + DAY;
  return !room.startedAt && Date.now() > room.invitedAt.getTime() + 7 * DAY;
}
