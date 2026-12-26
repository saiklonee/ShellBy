import { randomUUID } from "node:crypto";
import type { RunResult } from "@shellby/core/types";
import { user } from "@shellby/db/auth-schema";
import { db } from "@shellby/db/client";
import { eq } from "@shellby/db/orm";
import { questions, runs } from "@shellby/db/schema";
import { seed } from "@shellby/db/seed";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { prepareTestDb } from "../../../packages/db/test/prepare.ts";
import { type Access, createRoom, endRoom } from "../lib/rooms.ts";
import { toRunView } from "../lib/run-view.ts";
import { createRun, runQueue } from "../lib/runs.ts";

let access: Access;

beforeAll(async () => {
  await prepareTestDb();
  await seed();
  await db.insert(user).values({ id: "asha", name: "Asha", email: "asha@example.com" });
});
beforeEach(async () => {
  await runQueue().obliterate({ force: true });
  const [question] = await db.select().from(questions).where(eq(questions.slug, "two-sum"));
  const { roomId } = await createRoom({ interviewerId: "asha", questionId: question!.id });
  access = { roomId, role: "candidate", name: "Ravi" };
});
afterAll(async () => {
  await runQueue().close();
  await db.$client.end();
});

const run = (code = "x") => createRun({ access, language: "python", code });
const finish = () => db.update(runs).set({ status: "passed" }).where(eq(runs.roomId, access.roomId));

test("the server chooses the function name and tests", async () => {
  const created = await run("print(1)");
  if (!created.ok) throw new Error("not created");
  const job = await runQueue().getJob(created.runId);
  expect(job?.data).toMatchObject({ runId: created.runId, language: "python", code: "print(1)", entrypoint: "two_sum" });
  expect(job?.data.visibleTests).toHaveLength(2);
  expect(job?.data.hiddenTests).toHaveLength(5);
  expect((await db.select().from(runs).where(eq(runs.id, created.runId)))[0]).toMatchObject({ status: "queued", requestedBy: "candidate" });
});

test("two requests at the same moment create one run", async () => {
  const results = await Promise.all([run(), run()]);
  expect(results.filter((r) => r.ok)).toHaveLength(1);
  expect(results.find((r) => !r.ok)).toEqual({ ok: false, reason: "active", runId: results.find((r) => r.ok)!.runId });
  expect(await db.select().from(runs).where(eq(runs.roomId, access.roomId))).toHaveLength(1);
});

test("refuses the 11th run in a minute", async () => {
  for (let i = 0; i < 10; i++) {
    expect((await run()).ok).toBe(true);
    await finish();
  }
  expect(await run()).toEqual({ ok: false, reason: "rate" });
  await db.update(runs).set({ createdAt: new Date(Date.now() - 61_000) }).where(eq(runs.roomId, access.roomId));
  expect((await run()).ok).toBe(true);
});

test("refuses a run in an ended room", async () => {
  await endRoom({ roomId: access.roomId, interviewerId: "asha" });
  expect(await run()).toEqual({ ok: false, reason: "ended" });
});

const tests = [
  { id: "v1", args: ["visible input"], expected: 1, hidden: false },
  { id: "h1", args: ["SECRET-INPUT"], expected: "SECRET-EXPECTED", hidden: true },
  { id: "h2", args: ["SECRET-INPUT"], expected: "SECRET-EXPECTED", hidden: true },
];
const result: RunResult = {
  status: "runtime_error",
  output: "visible output",
  durationMs: 987654,
  tests: [
    { testId: "v1", hidden: false, outcome: "passed", actual: 1, durationMs: 2 },
    { testId: "h1", hidden: true, outcome: "error", error: "threw SECRET-INPUT", durationMs: 987651 },
    { testId: "h2", hidden: true, outcome: "failed", actual: "SECRET-INPUT", durationMs: 987652 },
  ],
};
const row = (values: Partial<typeof runs.$inferSelect> = {}): typeof runs.$inferSelect => ({
  id: randomUUID(), roomId: randomUUID(), requestedBy: "candidate", language: "python", code: "x",
  status: "runtime_error", result, createdAt: new Date(), finishedAt: new Date(), ...values,
});

test("a candidate's view has only pass or fail for hidden tests", () => {
  const view = toRunView(row(), tests, "candidate");
  expect(view.tests).toEqual([
    { hidden: false, outcome: "passed", input: ["visible input"], expected: 1, actual: 1, durationMs: 2 },
    { hidden: true, outcome: "failed" },
    { hidden: true, outcome: "failed" },
  ]);
  expect(view.output).toBe("visible output");
  expect(JSON.stringify(view)).not.toMatch(/SECRET|98765/);
});

test("a test that isn't known any more is treated as hidden", () => {
  const view = toRunView(row(), [], "candidate");
  expect(view.tests.map((t) => Object.keys(t))).toEqual([["hidden", "outcome"], ["hidden", "outcome"], ["hidden", "outcome"]]);
});

test("an interviewer sees everything", () => {
  const view = toRunView(row(), tests, "interviewer");
  expect(view.durationMs).toBe(987654);
  expect(view.tests[1]).toEqual({
    hidden: true, outcome: "error", input: ["SECRET-INPUT"], expected: "SECRET-EXPECTED", error: "threw SECRET-INPUT", durationMs: 987651,
  });
});

test("a run without a result has no tests yet", () => {
  expect(toRunView(row({ status: "queued", result: null }), tests, "candidate")).toMatchObject({ status: "queued", tests: [], output: "" });
});
