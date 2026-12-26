import { z } from "zod";
import { type Access, RoomError } from "../rooms.ts";
import { claude, type Model } from "./client.ts";
import { explainRun } from "./explain.ts";
import { suggestFollowUps } from "./follow-ups.ts";
import { summariseInterview } from "./summary.ts";

const requestSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("explain"), runId: z.uuid() }),
  z.object({ kind: z.literal("follow-ups") }),
  z.object({ kind: z.literal("summary") }),
]);

/** The only way to the AI. Throws a ZodError if the request isn't valid. */
export async function askCopilot(access: Access | null, input: unknown, model: Model = claude) {
  if (access?.role !== "interviewer") throw new RoomError("Only the interviewer can use the copilot.");
  const request = requestSchema.parse(input);
  switch (request.kind) {
    case "explain":
      return explainRun(access.roomId, request.runId, model);
    case "follow-ups":
      return suggestFollowUps(access.roomId, model);
    case "summary":
      return summariseInterview(access.roomId, model);
  }
}
