import { cookies, headers } from "next/headers";
import { cache } from "react";
import { auth } from "./auth.ts";
import { type Access, resolveAccess } from "./rooms.ts";

export type { Access };

const cookieName = (roomId: string) => `shellby_room_${roomId}`;

export const getUser = cache(async () => (await auth.api.getSession({ headers: await headers() }))?.user ?? null);

/** Who the current visitor is in this room, or null when they may not enter. */
export async function getAccess(roomId: string): Promise<Access | null> {
  const user = await getUser();
  const sessionToken = (await cookies()).get(cookieName(roomId))?.value;
  return resolveAccess({ roomId, userId: user?.id, sessionToken });
}

/** Lets the candidate return to this one room. */
export async function setCandidateCookie(roomId: string, sessionToken: string) {
  (await cookies()).set(cookieName(roomId), sessionToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 30 * 24 * 60 * 60,
  });
}
