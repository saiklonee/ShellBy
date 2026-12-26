import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { db } from "../src/client.ts";
import { user } from "../src/auth-schema.ts";
import { questions, rooms, runs } from "../src/schema.ts";
import { prepareTestDb } from "./prepare.ts";

let roomId: string;

beforeAll(prepareTestDb);
afterAll(() => db.$client.end());

beforeEach(async () => {
  await db.delete(rooms);
  await db.delete(questions);
  await db.delete(user);
  await db.insert(user).values({ id: "u1", name: "Asha", email: "asha@example.com" });
  const [question] = await db
    .insert(questions)
    .values({
      slug: "add",
      title: "Add",
      prompt: "Add two numbers.",
      difficulty: "easy",
      entrypoints: { javascript: "add", python: "add" },
      starterCode: { javascript: "", python: "" },
      tests: [{ id: "v1", args: [1, 2], expected: 3, hidden: false }],
    })
    .returning();
  const [room] = await db
    .insert(rooms)
    .values({ interviewerId: "u1", questionId: question!.id, inviteHash: "hash" })
    .returning();
  roomId = room!.id;
});

const addRun = (status: "queued" | "running" | "passed" = "queued") =>
  db.insert(runs).values({ roomId, requestedBy: "candidate", language: "python", code: "x", status }).returning();

test.each(["queued", "running"] as const)("refuses a second run while one is %s", async (status) => {
  await addRun(status);
  await expect(addRun()).rejects.toMatchObject({ cause: { constraint: "runs_one_active_per_room" } });
});

test("two runs at the same moment create one", async () => {
  const results = await Promise.allSettled([addRun(), addRun()]);
  expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
});

test("allows a new run after the first finishes", async () => {
  const [first] = await addRun();
  await db.update(runs).set({ status: "passed" }).where(eq(runs.id, first!.id));
  await expect(addRun()).resolves.toHaveLength(1);
});

test("deleting a room deletes its runs", async () => {
  await addRun("passed");
  await addRun();
  await db.delete(rooms).where(eq(rooms.id, roomId));
  expect(await db.select().from(runs)).toEqual([]);
});

test("stores document bytes and test cases unchanged", async () => {
  await db.update(rooms).set({ ydoc: new Uint8Array([0, 255, 7]) }).where(eq(rooms.id, roomId));
  const [room] = await db.select().from(rooms);
  const [question] = await db.select().from(questions);
  expect([...room!.ydoc!]).toEqual([0, 255, 7]);
  expect(question!.tests).toEqual([{ id: "v1", args: [1, 2], expected: 3, hidden: false }]);
});
