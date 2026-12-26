import { SCORE_AREAS } from "@shellby/core/schemas";
import { z } from "zod";
import { answer, claude, type Model, type Request } from "./client.ts";
import { describeInterview, evidenceSchema, type Interview, keepTrue, loadInterview } from "./interview.ts";

const areas = Object.values(SCORE_AREAS);
// There are no fields for a score, a rating or hiring, so the AI has nowhere to put one.
const schema = z.object({
  points: z.array(z.object({ area: z.enum(areas), text: z.string(), evidence: z.array(evidenceSchema) })),
  notObserved: z.array(z.string()),
});
export type Summary = z.infer<typeof schema>;

export function summaryRequest(interview: Interview): Request<Summary> {
  const { data, exists } = describeInterview(interview);
  return {
    kind: "summary",
    system: `Summarise the interview so the interviewer can remember it. Give three to eight points, in the order they happened.
- area: the part of the interview the point belongs to.
- text: one thing that happened, such as a bug, how it was found, or a change of approach. Describe it without judging it.
- evidence: the moments that show it. Copy eventSeq or runId exactly from the data. Points without real evidence are thrown away.
- notObserved: things an interviewer may care about that this data can't show, such as how the candidate explained their thinking.`,
    data,
    schema,
    check: ({ points, notObserved }) => ({ points: keepTrue(points, exists), notObserved }),
  };
}

export const summariseInterview = async (roomId: string, model: Model = claude) =>
  answer(roomId, summaryRequest(await loadInterview(roomId)), model);
