import { HocuspocusProvider } from "@hocuspocus/provider";
import { signSyncPass, type SyncPass } from "@shellby/core/sync-pass";
import { user } from "@shellby/db/auth-schema";
import { db } from "@shellby/db/client";
import { eq } from "@shellby/db/orm";
import { questions, rooms } from "@shellby/db/schema";
import { createRoom, joinRoom } from "web/lib/rooms.ts";
import * as Y from "yjs";
import { startSync } from "../src/server.ts";

export const SECRET = "test secret";
export const startTestSync = (port = 0, recheckMs?: number) =>
  startSync({ port, secret: SECRET, redisUrl: process.env.REDIS_URL!, recheckMs });

/** A room with an interviewer (Asha) and a candidate (Ravi). */
export async function makeRoom() {
  await db.insert(user).values({ id: "asha", name: "Asha", email: "asha@example.com" }).onConflictDoNothing();
  const [question] = await db.select().from(questions).where(eq(questions.slug, "two-sum"));
  const { roomId, inviteToken } = await createRoom({ interviewerId: "asha", questionId: question!.id });
  await joinRoom({ inviteToken, name: "Ravi" });
  return { roomId, question: question! };
}

export async function passFor(roomId: string, role: SyncPass["role"]) {
  const [room] = await db.select().from(rooms).where(eq(rooms.id, roomId));
  const session = role === "candidate" ? room!.candidateSessionHash!.slice(0, 16) : undefined;
  return signSyncPass({ roomId, role, name: role, session }, SECRET);
}

const open = new Set<HocuspocusProvider>();
export function closeClients() {
  for (const provider of open) provider.destroy();
  open.clear();
}

export function connect(url: string, roomId: string, token: string | (() => Promise<string>)) {
  const events: string[] = [];
  const messages: string[] = [];
  const provider = new HocuspocusProvider({
    url,
    name: `room:${roomId}`,
    token,
    document: new Y.Doc(),
    onSynced: () => events.push("synced"),
    onAuthenticationFailed: () => events.push("refused"),
    onStateless: ({ payload }) => messages.push(payload),
  });
  open.add(provider);
  const code = provider.document.getText("code:javascript");
  return { provider, code, events, messages, socket: provider.configuration.websocketProvider };
}
