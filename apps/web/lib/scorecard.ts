import { type Scorecard, scorecardSchema } from "@shellby/core/schemas";
import { db } from "@shellby/db/client";
import { eq } from "@shellby/db/orm";
import { scorecards } from "@shellby/db/schema";
import { type Access, RoomError } from "./rooms.ts";

function interviewerRoom(access: Access | null) {
  if (access?.role !== "interviewer") throw new RoomError("Only the interviewer can use the scorecard.");
  return access.roomId;
}

export async function getScorecard(access: Access | null): Promise<Scorecard> {
  const [saved] = await db
    .select({ ratings: scorecards.ratings, notes: scorecards.notes })
    .from(scorecards)
    .where(eq(scorecards.roomId, interviewerRoom(access)));
  return saved ?? { ratings: {}, notes: "" };
}

/** Throws a ZodError if the input isn't a valid scorecard. */
export async function saveScorecard(access: Access | null, input: unknown) {
  const roomId = interviewerRoom(access);
  const values = { ...scorecardSchema.parse(input), updatedAt: new Date() };
  await db.insert(scorecards).values({ roomId, ...values }).onConflictDoUpdate({ target: scorecards.roomId, set: values });
}
