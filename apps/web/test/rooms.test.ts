import { randomUUID } from "node:crypto";
import { db } from "@shellby/db/client";
import { user } from "@shellby/db/auth-schema";
import { questions, rooms, runs } from "@shellby/db/schema";
import { seed } from "@shellby/db/seed";
import { eq } from "@shellby/db/orm";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { prepareTestDb } from "../../../packages/db/test/prepare.ts";
import { createRoom, deleteRoom, endRoom, findInvite, joinRoom, resetInvite, resolveAccess } from "../lib/rooms.ts";

const DAY = 24 * 60 * 60 * 1000;
const ago = (ms: number) => new Date(Date.now() - ms);
let questionId: string;

beforeAll(async () => {
  await prepareTestDb();
  await seed();
  questionId = (await db.select().from(questions))[0]!.id;
});
afterAll(() => db.$client.end());
beforeEach(async () => {
  await db.delete(rooms);
  await db.delete(user);
  await db.insert(user).values([
    { id: "asha", name: "Asha", email: "asha@example.com" },
    { id: "other", name: "Other", email: "other@example.com" },
  ]);
});

const newRoom = () => createRoom({ interviewerId: "asha", questionId });
const setRoom = (id: string, values: Partial<typeof rooms.$inferInsert>) =>
  db.update(rooms).set(values).where(eq(rooms.id, id));
const getRoom = async (id: string) => (await db.select().from(rooms).where(eq(rooms.id, id)))[0];

test("tokens are long, random and stored only as hashes", async () => {
  const { roomId, inviteToken } = await newRoom();
  const { sessionToken } = await joinRoom({ inviteToken, name: "Ravi" });
  const stored = JSON.stringify(await getRoom(roomId));
  for (const token of [inviteToken, sessionToken]) {
    expect(Buffer.from(token, "base64url")).toHaveLength(32);
    expect(stored).not.toContain(token);
  }
});

test("the interviewer has access and another interviewer doesn't", async () => {
  const { roomId } = await newRoom();
  expect(await resolveAccess({ roomId, userId: "asha" })).toEqual({ roomId, role: "interviewer", name: "Asha" });
  expect(await resolveAccess({ roomId, userId: "other" })).toBeNull();
  expect(await resolveAccess({ roomId })).toBeNull();
  expect(await resolveAccess({ roomId: "not-an-id", userId: "asha" })).toBeNull();
});

test("another interviewer can't end, reset or delete the room", async () => {
  const { roomId, inviteToken } = await newRoom();
  const input = { roomId, interviewerId: "other" };
  await expect(endRoom(input)).rejects.toThrow("not found");
  await expect(resetInvite(input)).rejects.toThrow("not found");
  await expect(deleteRoom(input)).rejects.toThrow("not found");
  expect((await getRoom(roomId))?.status).toBe("waiting");
  expect(await findInvite(inviteToken)).not.toBeNull();
});

test("opening the link doesn't claim the place, and joining does", async () => {
  const { roomId, inviteToken } = await newRoom();
  await findInvite(inviteToken);
  expect(await getRoom(roomId)).toMatchObject({ status: "waiting", startedAt: null });
  const joined = await joinRoom({ inviteToken, name: "  Ravi  " });
  expect(joined.roomId).toBe(roomId);
  expect(await getRoom(roomId)).toMatchObject({ status: "live", candidateName: "Ravi", startedAt: expect.any(Date) });
});

test("a wrong token fails", async () => {
  await newRoom();
  expect(await findInvite("wrong")).toBeNull();
  await expect(joinRoom({ inviteToken: "wrong", name: "Ravi" })).rejects.toThrow("This link doesn't work");
});

test("refuses a second candidate, even at the same moment", async () => {
  const { inviteToken } = await newRoom();
  const results = await Promise.allSettled([
    joinRoom({ inviteToken, name: "Ravi" }),
    joinRoom({ inviteToken, name: "Mia" }),
  ]);
  expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
  await expect(joinRoom({ inviteToken, name: "Lee" })).rejects.toThrow("This interview already has a candidate.");
});

test("the candidate can return with their cookie, but only to their own room", async () => {
  const first = await newRoom();
  const second = await newRoom();
  const { sessionToken } = await joinRoom({ inviteToken: first.inviteToken, name: "Ravi" });
  expect(await resolveAccess({ roomId: first.roomId, sessionToken })).toEqual({
    roomId: first.roomId, role: "candidate", name: "Ravi",
  });
  expect(await resolveAccess({ roomId: second.roomId, sessionToken })).toBeNull();
  expect(await resolveAccess({ roomId: first.roomId, sessionToken: "wrong" })).toBeNull();
});

test("the link and cookie stop 24 hours after the end", async () => {
  const { roomId, inviteToken } = await newRoom();
  const { sessionToken } = await joinRoom({ inviteToken, name: "Ravi" });
  await setRoom(roomId, { status: "ended", endedAt: ago(DAY - 60_000) });
  expect(await findInvite(inviteToken)).not.toBeNull();
  expect(await resolveAccess({ roomId, sessionToken })).not.toBeNull();
  await setRoom(roomId, { endedAt: ago(DAY + 60_000) });
  expect(await findInvite(inviteToken)).toBeNull();
  expect(await resolveAccess({ roomId, sessionToken })).toBeNull();
  expect(await resolveAccess({ roomId, userId: "asha" })).not.toBeNull();
});

test("the link stops after 7 unused days, and a reset starts a new 7 days", async () => {
  const { roomId, inviteToken } = await newRoom();
  await setRoom(roomId, { invitedAt: ago(7 * DAY + 60_000) });
  await expect(joinRoom({ inviteToken, name: "Ravi" })).rejects.toThrow("This link doesn't work");
  const fresh = await resetInvite({ roomId, interviewerId: "asha" });
  await expect(joinRoom({ inviteToken: fresh.inviteToken, name: "Ravi" })).resolves.toMatchObject({ roomId });
});

test("a started interview's link doesn't expire", async () => {
  const { roomId, inviteToken } = await newRoom();
  await joinRoom({ inviteToken, name: "Ravi" });
  await setRoom(roomId, { invitedAt: ago(30 * DAY) });
  expect(await findInvite(inviteToken)).not.toBeNull();
});

test("resetting stops the old link, signs the candidate out and keeps the code", async () => {
  const { roomId, inviteToken } = await newRoom();
  const { sessionToken } = await joinRoom({ inviteToken, name: "Ravi" });
  await setRoom(roomId, { ydoc: new Uint8Array([1, 2]) });
  const fresh = await resetInvite({ roomId, interviewerId: "asha" });
  expect(await findInvite(inviteToken)).toBeNull();
  expect(await resolveAccess({ roomId, sessionToken })).toBeNull();
  expect([...(await getRoom(roomId))!.ydoc!]).toEqual([1, 2]);
  await expect(joinRoom({ inviteToken: fresh.inviteToken, name: "Mia" })).resolves.toMatchObject({ roomId });
});

test.each(["", "   ", "x".repeat(41), "a\u0000b", "a\nb"])("refuses the name %j", async (name) => {
  const { inviteToken } = await newRoom();
  await expect(joinRoom({ inviteToken, name })).rejects.toThrow("Enter a name");
});

test("nobody can join after the end, and ending twice is safe", async () => {
  const { roomId, inviteToken } = await newRoom();
  await endRoom({ roomId, interviewerId: "asha" });
  const first = await getRoom(roomId);
  await endRoom({ roomId, interviewerId: "asha" });
  expect((await getRoom(roomId))?.endedAt).toEqual(first?.endedAt);
  await expect(joinRoom({ inviteToken, name: "Ravi" })).rejects.toThrow("This interview has ended.");
});

test("deleting removes the room and its runs", async () => {
  const { roomId } = await newRoom();
  await db.insert(runs).values({ id: randomUUID(), roomId, requestedBy: "candidate", language: "python", code: "x" });
  await deleteRoom({ roomId, interviewerId: "asha" });
  expect(await getRoom(roomId)).toBeUndefined();
  expect(await db.select().from(runs)).toEqual([]);
});

test("refuses an unknown question", async () => {
  await expect(createRoom({ interviewerId: "asha", questionId: randomUUID() })).rejects.toThrow("Choose a question");
});
