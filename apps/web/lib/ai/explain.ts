import { z } from "zod";
import { AiError, answer, claude, type Model, type Request } from "./client.ts";
import { describeQuestion, describeRun, type Interview, loadInterview } from "./interview.ts";

const schema = z.object({
  whatHappened: z.string(),
  likelyCause: z.string(),
  timeComplexity: z.string(),
  spaceComplexity: z.string(),
  uncertain: z.array(z.string()),
});
export type Explanation = z.infer<typeof schema>;

export function explainRequest({ question, runs }: Interview, runId: string): Request<Explanation> {
  const run = runs.find(({ id }) => id === runId);
  if (!run) throw new AiError("This run was not found.");
  if (run.status === "queued" || run.status === "running") throw new AiError("Wait for the run to finish first.");
  return {
    kind: "explain",
    system: `Explain one run of the candidate's code to the interviewer.
- whatHappened: what the tests showed, in one or two sentences.
- likelyCause: why, pointing at the exact part of the code. If all tests passed, say why the approach works.
- timeComplexity and spaceComplexity: big O of this code as written, with a few words on why.
- uncertain: anything you can't be sure of from this data. Leave it empty if there is nothing.`,
    data: { question: describeQuestion(question), run: describeRun(run, question) },
    schema,
    check: (explanation) => explanation,
  };
}

export const explainRun = async (roomId: string, runId: string, model: Model = claude) =>
  answer(roomId, explainRequest(await loadInterview(roomId), runId), model);
