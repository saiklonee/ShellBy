import { db } from "@shellby/db/client";
import { eq } from "@shellby/db/orm";
import { roomEvents, rooms, runs } from "@shellby/db/schema";
import { seed } from "@shellby/db/seed";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import { createPlayer } from "web/lib/player.ts";
import { getReplay, type ReplayEvent } from "web/lib/replay.ts";
import { endRoom } from "web/lib/rooms.ts";
import * as Y from "yjs";
import { prepareTestDb } from "../../../packages/db/test/prepare.ts";
import { closeClients, connect, makeRoom, passFor, startTestSync } from "./helpers.ts";

let sync: Awaited<ReturnType<typeof startTestSync>>;
let roomId: string;
let starter: string;

beforeAll(async () => {
  await prepareTestDb();
  await seed();
});
beforeEach(async () => {
  sync = await startTestSync();
  const room = await makeRoom();
  roomId = room.roomId;
  starter = room.question.starterCode.javascript;
});
afterEach(async () => {
  closeClients();
  await sync.close();
});
afterAll(() => db.$client.end());

const eventually = (read: () => unknown) => expect.poll(read, { timeout: 8_000 });
async function join(role: "interviewer" | "candidate") {
  const client = connect(sync.url, roomId, () => passFor(roomId, role));
  await eventually(() => client.events).toContain("synced");
  return client;
}
const replay = async () => (await getReplay(roomId)) ?? [];
const finalCode = (events: ReplayEvent[]) => createPlayer(events).seek(Infinity).code;
const kinds = async () => (await replay()).map(({ kind }) => kind);

test("replaying every event gives exactly the final code", async () => {
  const [a, b] = [await join("interviewer"), await join("candidate")];
  for (let i = 0; i < 30; i++) {
    a.code.insert(0, `// a${i}\n`);
    b.code.insert(b.code.length, `// b${i}\n`);
    if (i % 5 === 0) b.code.delete(2, 4);
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
  await eventually(() => a.code.toString() === b.code.toString()).toBe(true);
  await eventually(async () => finalCode(await replay())).toBe(a.code.toString());
  // Batches of 500 ms, not one row for each edit
  expect((await kinds()).filter((kind) => kind === "edit").length).toBeLessThan(12);
});

test("events stay in order after a restart", async () => {
  const before = await join("candidate");
  before.code.insert(0, "// one\n");
  await eventually(async () => finalCode(await replay())).toContain("// one");
  closeClients();
  await sync.close();
  sync = await startTestSync();
  const after = await join("candidate");
  after.code.insert(0, "// two\n");
  await eventually(async () => finalCode(await replay())).toBe(`// two\n// one\n${starter}`);
  const events = await replay();
  const seqs = events.flatMap(({ seq }) => (seq === null ? [] : [seq]));
  expect(seqs).toEqual(seqs.map((_, i) => i + 1));
  expect(events.map(({ at }) => at)).toEqual(events.map(({ at }) => at).sort((a, b) => a - b));
});

test("records joining, leaving, the language, runs and the end", async () => {
  const candidate = await join("candidate");
  candidate.provider.document.getMap("meta").set("language", "python");
  await eventually(kinds).toContain("language");
  const [run] = await db.insert(runs).values({ roomId, requestedBy: "candidate", language: "python", code: "x" }).returning();
  candidate.provider.destroy();
  await eventually(kinds).toContain("left");
  await endRoom({ roomId, interviewerId: "asha" });
  const events = await replay();
  expect(events.map(({ kind }) => kind).filter((kind) => kind !== "edit")).toEqual(["joined", "language", "run", "left", "ended"]);
  expect(events.find(({ kind }) => kind === "run")).toMatchObject({ runId: run!.id, status: "queued" });
  expect(events.find(({ kind }) => kind === "joined")).toMatchObject({ role: "candidate" });
  expect(createPlayer(events).seek(Infinity).language).toBe("python");
});

test("reading the room after the interview isn't part of the replay", async () => {
  await join("candidate");
  await eventually(kinds).toContain("joined");
  await endRoom({ roomId, interviewerId: "asha" });
  await join("interviewer");
  const saved = () => db.select().from(roomEvents).where(eq(roomEvents.roomId, roomId));
  await eventually(async () => (await saved()).filter(({ kind }) => kind === "joined").length).toBe(2);
  expect((await kinds()).at(-1)).toBe("ended");
});

test("a room made before replays existed has none, even when it is edited again", async () => {
  const document = new Y.Doc();
  document.getText("code:javascript").insert(0, "old");
  await db.update(rooms).set({ ydoc: Y.encodeStateAsUpdate(document) }).where(eq(rooms.id, roomId));
  const client = await join("candidate");
  client.code.insert(0, "new ");
  await new Promise((resolve) => setTimeout(resolve, 1_000));
  expect(await getReplay(roomId)).toBeNull();
  expect(await db.select().from(roomEvents).where(eq(roomEvents.roomId, roomId))).toEqual([]);
});

test("edits recorded just before a crash aren't lost from the room", async () => {
  const client = await join("candidate");
  const [{ ydoc } = {}] = await db.select({ ydoc: rooms.ydoc }).from(rooms).where(eq(rooms.id, roomId));
  client.code.insert(0, "// recorded\n");
  await eventually(async () => finalCode(await replay())).toContain("// recorded");
  closeClients();
  await sync.close();
  await db.update(rooms).set({ ydoc }).where(eq(rooms.id, roomId)); // as if the slower save never happened
  sync = await startTestSync();
  expect((await join("interviewer")).code.toString()).toBe(`// recorded\n${starter}`);
});
