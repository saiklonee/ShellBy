"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getUser, setCandidateCookie } from "../lib/access.ts";
import { createRoom, deleteRoom, endRoom, joinRoom, resetInvite, RoomError } from "../lib/rooms.ts";

export type LinkState = { error?: string; roomId?: string; inviteToken?: string };

async function interviewerId() {
  const user = await getUser();
  if (!user) redirect("/");
  return user.id;
}

/** Turns a RoomError into a message for the form. Anything else is a real failure. */
function message(error: unknown) {
  if (error instanceof RoomError) return error.message;
  throw error;
}

export async function createRoomAction(_: LinkState, form: FormData): Promise<LinkState> {
  const id = await interviewerId();
  try {
    return await createRoom({ interviewerId: id, questionId: String(form.get("questionId")) });
  } catch (error) {
    return { error: message(error) };
  }
}

export async function resetInviteAction(_: LinkState, form: FormData): Promise<LinkState> {
  const id = await interviewerId();
  const roomId = String(form.get("roomId"));
  try {
    const { inviteToken } = await resetInvite({ roomId, interviewerId: id });
    revalidatePath("/");
    return { roomId, inviteToken };
  } catch (error) {
    return { error: message(error) };
  }
}

export async function endRoomAction(roomId: string) {
  await endRoom({ roomId, interviewerId: await interviewerId() });
}

export async function deleteRoomAction(form: FormData) {
  const id = await interviewerId();
  try {
    await deleteRoom({ roomId: String(form.get("roomId")), interviewerId: id });
  } catch (error) {
    message(error); // already deleted, so there is nothing left to do
  }
  revalidatePath("/");
}

export async function joinAction(_: { error?: string }, form: FormData): Promise<{ error?: string }> {
  let roomId: string;
  try {
    const joined = await joinRoom({ inviteToken: String(form.get("token")), name: String(form.get("name") ?? "") });
    roomId = joined.roomId;
    await setCandidateCookie(roomId, joined.sessionToken);
  } catch (error) {
    return { error: message(error) };
  }
  redirect(`/rooms/${roomId}`);
}
