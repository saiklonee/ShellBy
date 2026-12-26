import { signSyncPass } from "@shellby/core/sync-pass";
import { db } from "@shellby/db/client";
import { eq } from "@shellby/db/orm";
import { rooms } from "@shellby/db/schema";
import { seed } from "@shellby/db/seed";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import { resetInvite } from "web/lib/rooms.ts";
import { prepareTestDb } from "../../../packages/db/test/prepare.ts";
import { closeClients, connect, makeRoom, passFor, SECRET, startTestSync } from "./helpers.ts";

let sync: Awaited<ReturnType<typeof startTestSync>>;
let room: Awaited<ReturnType<typeof makeRoom>>;

beforeAll(async () => {
  await prepareTestDb();
  await seed();
});
beforeEach(async () => {
  sync = await startTestSync();
  room = await makeRoom();
});
afterEach(async () => {
  closeClients();
  await sync.close();
});
afterAll(() => db.$client.end());

const join = (role: "interviewer" | "candidate" = "interviewer") =>
  connect(sync.url, room.roomId, () => passFor(room.roomId, role));
const synced = (client: ReturnType<typeof connect>) =>
  expect.poll(() => client.events, { timeout: 5_000 }).toContain("synced");
const eventually = (read: () => unknown) => expect.poll(read, { timeout: 5_000 });

test("a new room starts with the starter code in both languages", async () => {
  const client = join();
  await synced(client);
  expect(client.code.toString()).toBe(room.question.starterCode.javascript);
  expect(client.provider.document.getText("code:python").toString()).toBe(room.question.starterCode.python);
  expect(client.provider.document.getMap("meta").get("language")).toBe("javascript");
});

test("edits appear on both sides", async () => {
  const [a, b] = [join("interviewer"), join("candidate")];
  await Promise.all([synced(a), synced(b)]);
  a.code.insert(0, "// from a\n");
  await eventually(() => b.code.toString()).toContain("// from a");
  b.code.insert(0, "// from b\n");
  await eventually(() => a.code.toString()).toContain("// from b");
});

test("edits made on both sides while one is offline are merged", async () => {
  const [a, b] = [join("interviewer"), join("candidate")];
  await Promise.all([synced(a), synced(b)]);
  b.socket.disconnect();
  await eventually(() => b.socket.status).toBe("disconnected");
  a.code.insert(0, "// online\n");
  b.code.insert(b.code.length, "// offline\n");
  await b.socket.connect();
  await eventually(() => a.code.toString()).toContain("// offline");
  await eventually(() => b.code.toString()).toContain("// online");
  expect(a.code.toString()).toBe(b.code.toString());
});

test("a server restart keeps the code", async () => {
  const before = join();
  await synced(before);
  before.code.insert(0, "// keep me\n");
  const watcher = join("candidate");
  await eventually(() => watcher.code.toString()).toContain("// keep me"); // so the server has it
  closeClients();
  await sync.close();
  sync = await startTestSync();
  const after = join();
  await synced(after);
  expect(after.code.toString()).toBe(`// keep me\n${room.question.starterCode.javascript}`);
});

test("reconnecting 5 times, and a restart, leave one copy of the starter code", async () => {
  const client = join();
  await synced(client);
  for (let i = 0; i < 5; i++) {
    client.socket.disconnect();
    await eventually(() => client.socket.status).toBe("disconnected");
    client.events.length = 0;
    await client.socket.connect();
    await synced(client);
  }
  const port = Number(new URL(sync.url).port);
  await sync.close();
  client.events.length = 0;
  sync = await startTestSync(port);
  await expect.poll(() => client.events, { timeout: 15_000 }).toContain("synced");
  expect(client.code.toString()).toBe(room.question.starterCode.javascript);
});

test("code is saved without anyone leaving", async () => {
  const client = join();
  await synced(client);
  const saved = async () => (await db.select().from(rooms).where(eq(rooms.id, room.roomId)))[0]!.ydoc!.length;
  const before = await saved();
  client.code.insert(0, "x".repeat(500));
  await expect.poll(saved, { timeout: 6_000 }).toBeGreaterThan(before + 400);
});

test("refuses a pass for another room, an old pass and a fake pass", async () => {
  const other = await makeRoom();
  const expired = signSyncPass({ roomId: room.roomId, role: "interviewer", name: "x" }, SECRET);
  const now = Date.now;
  Date.now = () => now() + 61_000;
  const old = connect(sync.url, room.roomId, expired);
  await eventually(() => old.events).toContain("refused");
  Date.now = now;
  const wrongRoom = connect(sync.url, room.roomId, await passFor(other.roomId, "interviewer"));
  const fake = connect(sync.url, room.roomId, "a.b");
  await eventually(() => wrongRoom.events).toContain("refused");
  await eventually(() => fake.events).toContain("refused");
  for (const client of [old, wrongRoom, fake]) expect(client.code.toString()).toBe("");
});

test("a pass made before the link was reset is refused", async () => {
  const pass = await passFor(room.roomId, "candidate");
  await resetInvite({ roomId: room.roomId, interviewerId: "asha" });
  const client = connect(sync.url, room.roomId, pass);
  await eventually(() => client.events).toContain("refused");
});

test("a message over 1 MB is refused and the room keeps working", async () => {
  const [a, b] = [join("interviewer"), join("candidate")];
  await Promise.all([synced(a), synced(b)]);
  a.code.insert(0, "x".repeat(1_100_000));
  await new Promise((resolve) => setTimeout(resolve, 1_000));
  a.provider.destroy();
  b.code.insert(0, "// still here\n");
  const c = join();
  await eventually(() => c.code.toString()).toContain("// still here");
  expect(c.code.length).toBeLessThan(10_000);
});

test("the health page answers", async () => {
  const response = await fetch(`${sync.url.replace("ws", "http")}/health`);
  expect([response.status, await response.json()]).toEqual([200, { ok: true }]);
});
