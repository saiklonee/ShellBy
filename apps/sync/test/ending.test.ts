import { RUN_QUEUE } from "@shellby/core/queue";
import { db } from "@shellby/db/client";
import { eq } from "@shellby/db/orm";
import { rooms, runs } from "@shellby/db/schema";
import { seed } from "@shellby/db/seed";
import { Worker } from "bullmq";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import { deleteRoom, endRoom, resetInvite } from "web/lib/rooms.ts";
import { createRun, runQueue } from "web/lib/runs.ts";
import { prepareTestDb } from "../../../packages/db/test/prepare.ts";
import { closeClients, connect, makeRoom, passFor, startTestSync } from "./helpers.ts";

let sync: Awaited<ReturnType<typeof startTestSync>>;
let roomId: string;

beforeAll(async () => {
  await prepareTestDb();
  await seed();
});
beforeEach(async () => {
  await runQueue().obliterate({ force: true });
  sync = await startTestSync();
  ({ roomId } = await makeRoom());
});
afterEach(async () => {
  closeClients();
  await sync.close();
});
afterAll(async () => {
  await runQueue().close();
  await db.$client.end();
});

type Client = ReturnType<typeof connect>;
const eventually = (read: () => unknown) => expect.poll(read, { timeout: 8_000 });
const syncs = (client: Client) => client.events.filter((event) => event === "synced").length;
async function join(role: "interviewer" | "candidate") {
  const client = connect(sync.url, roomId, () => passFor(roomId, role));
  await eventually(() => syncs(client)).toBe(1);
  return client;
}
/** What the server has now, seen by someone who has just joined. */
const serverCode = async () => (await join("interviewer")).code.toString();
const end = () => endRoom({ roomId, interviewerId: "asha" });

test("after the end, everyone reconnects and edits are refused", async () => {
  const [a, b] = [await join("interviewer"), await join("candidate")];
  b.code.insert(0, "// in time\n");
  await eventually(() => a.code.toString()).toContain("// in time");
  await end();
  await eventually(() => [syncs(a), syncs(b)]).toEqual([2, 2]);
  a.code.insert(0, "// late a\n");
  b.code.insert(0, "// late b\n");
  await new Promise((resolve) => setTimeout(resolve, 500));
  const code = await serverCode();
  expect(code).toContain("// in time");
  expect(code).not.toContain("late");
});

test("someone who was offline at the end can't add late edits", async () => {
  const client = await join("candidate");
  client.socket.disconnect();
  await eventually(() => client.socket.status).toBe("disconnected");
  client.code.insert(0, "// late\n");
  await end();
  await client.socket.connect();
  await eventually(() => syncs(client)).toBe(2);
  await new Promise((resolve) => setTimeout(resolve, 500));
  expect(await serverCode()).not.toContain("late");
});

test("a missed message can't leave the room editable", async () => {
  await sync.close();
  sync = await startTestSync(0, 300);
  const client = await join("candidate");
  await db.update(rooms).set({ status: "ended", endedAt: new Date() }).where(eq(rooms.id, roomId));
  await eventually(() => syncs(client)).toBe(2);
  client.code.insert(0, "// late\n");
  await new Promise((resolve) => setTimeout(resolve, 500));
  expect(await serverCode()).not.toContain("late");
});

test("a run waiting at the end still finishes and is announced", async () => {
  const client = await join("candidate");
  const run = await createRun({ access: { roomId, role: "candidate", name: "Ravi" }, language: "python", code: "x" });
  if (!run.ok) throw new Error(run.reason);
  await end();
  await eventually(() => syncs(client)).toBe(2);
  client.messages.length = 0;
  const worker = new Worker(RUN_QUEUE, async () => ({ status: "passed", tests: [], output: "", durationMs: 1 }), {
    connection: { url: process.env.REDIS_URL!, maxRetriesPerRequest: null },
  });
  await eventually(async () => (await db.select().from(runs).where(eq(runs.id, run.runId)))[0]?.status).toBe("passed");
  await eventually(() => client.messages.join()).toContain(run.runId);
  await worker.close();
});

test("a new link disconnects the old candidate and nobody else", async () => {
  const interviewer = await join("interviewer");
  const candidate = connect(sync.url, roomId, await passFor(roomId, "candidate"));
  await eventually(() => candidate.events).toContain("synced");
  await resetInvite({ roomId, interviewerId: "asha" });
  await eventually(() => candidate.events).toContain("refused");
  expect(syncs(interviewer)).toBe(1);
});

test("deleting a room disconnects everyone in it", async () => {
  const client = connect(sync.url, roomId, await passFor(roomId, "interviewer"));
  await eventually(() => client.events).toContain("synced");
  await deleteRoom({ roomId, interviewerId: "asha" });
  await eventually(() => client.events).toContain("refused");
});
