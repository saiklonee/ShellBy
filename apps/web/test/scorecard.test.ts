import { user } from "@shellby/db/auth-schema";
import { db } from "@shellby/db/client";
import { questions, scorecards } from "@shellby/db/schema";
import { seed } from "@shellby/db/seed";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { prepareTestDb } from "../../../packages/db/test/prepare.ts";
import { type Access, createRoom, joinRoom, resolveAccess } from "../lib/rooms.ts";
import { getScorecard, saveScorecard } from "../lib/scorecard.ts";

let interviewer: Access;
let candidate: Access;

beforeAll(async () => {
  await prepareTestDb();
  await seed();
  await db.insert(user).values({ id: "asha", name: "Asha", email: "asha@example.com" });
});
afterAll(() => db.$client.end());
beforeEach(async () => {
  const [question] = await db.select().from(questions);
  const { roomId, inviteToken } = await createRoom({ interviewerId: "asha", questionId: question!.id });
  const { sessionToken } = await joinRoom({ inviteToken, name: "Ravi" });
  interviewer = (await resolveAccess({ roomId, userId: "asha" }))!;
  candidate = (await resolveAccess({ roomId, sessionToken }))!;
});

const good = { ratings: { testing: { score: 3, reason: "Tried an empty list first" } }, notes: "Calm" };

test("a rating without a reason is refused, and nothing is saved", async () => {
  for (const reason of [undefined, "", "   "]) {
    const input = { ratings: { testing: { score: 3, reason } }, notes: "" };
    await expect(saveScorecard(interviewer, input)).rejects.toThrow("reason");
  }
  expect(await getScorecard(interviewer)).toEqual({ ratings: {}, notes: "" });
});

test("only the four areas and whole scores from 1 to 4 are accepted", async () => {
  for (const ratings of [
    { testing: { score: 0, reason: "x" } },
    { testing: { score: 5, reason: "x" } },
    { testing: { score: 2.5, reason: "x" } },
    { hire: { score: 4, reason: "x" } },
  ]) {
    await expect(saveScorecard(interviewer, { ratings, notes: "" })).rejects.toThrow();
  }
});

test("a candidate can't read or change it", async () => {
  await saveScorecard(interviewer, good);
  await expect(getScorecard(candidate)).rejects.toThrow("Only the interviewer");
  await expect(saveScorecard(candidate, good)).rejects.toThrow("Only the interviewer");
  await expect(getScorecard(null)).rejects.toThrow("Only the interviewer");
});

test("saving again updates the same scorecard", async () => {
  await db.delete(scorecards);
  await saveScorecard(interviewer, good);
  const next = { ratings: { ...good.ratings, communication: { score: 4, reason: "Said every step" } }, notes: "Calm, clear" };
  await saveScorecard(interviewer, next);
  expect(await getScorecard(interviewer)).toEqual(next);
  expect(await db.select().from(scorecards)).toHaveLength(1);
});
