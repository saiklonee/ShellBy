import { z } from "zod";
import { answer, claude, type Model, type Request } from "./client.ts";
import { describeInterview, evidenceSchema, type Interview, keepTrue, loadInterview } from "./interview.ts";

const followUpSchema = z.object({ question: z.string(), why: z.string(), evidence: z.array(evidenceSchema) });
const schema = z.object({ questions: z.array(followUpSchema) });
export type FollowUp = z.infer<typeof followUpSchema>;

export function followUpsRequest(interview: Interview): Request<z.infer<typeof schema>, FollowUp[]> {
  const { data, exists } = describeInterview(interview);
  return {
    kind: "follow-ups",
    system: `Suggest up to three questions the interviewer could ask next. Ask about choices in the candidate's own code, cases it misses, or how it would change with different needs. Don't give the answer away in the question.
- question: the words the interviewer can say.
- why: what this would show, in one sentence.
- evidence: the moments that led to the question. Copy eventSeq or runId exactly from the data.`,
    data,
    schema,
    check: ({ questions }) => keepTrue(questions, exists),
  };
}

export const suggestFollowUps = async (roomId: string, model: Model = claude) =>
  answer(roomId, followUpsRequest(await loadInterview(roomId)), model);
