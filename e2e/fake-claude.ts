// Answers like the Claude API, so browser tests use the real SDK without paying.
import { createServer } from "node:http";

const evidenceOf = (prompt: string) => {
  const runId = /"runId":"([^"]+)"/.exec(prompt)?.[1];
  return runId ? [{ runId }] : [];
};
const madeUp = [{ eventSeq: 99_999 }];

createServer(async (request, response) => {
  let body = "";
  for await (const chunk of request) body += chunk;
  if (request.method !== "POST") return void response.end();
  const { messages, output_config } = JSON.parse(body);
  const prompt: string = messages[0].content;
  const fields = output_config.format.schema.properties;
  const answer = fields.points
    ? {
        points: [
          { area: "Testing and debugging", text: "The first run failed.", evidence: evidenceOf(prompt) },
          { area: "Code quality", text: "This never happened.", evidence: madeUp },
        ],
        notObserved: ["How the candidate explained their thinking"],
      }
    : fields.questions
      ? { questions: [{ question: "What if the list is empty?", why: "Shows how they handle edge cases.", evidence: evidenceOf(prompt) }] }
      : { whatHappened: "It always returned [7, 7].", likelyCause: "The answer is fixed.", timeComplexity: "O(1)", spaceComplexity: "O(1)", uncertain: [] };
  response.setHeader("Content-Type", "application/json");
  response.end(
    JSON.stringify({
      id: "msg_fake",
      type: "message",
      role: "assistant",
      model: "fake",
      content: [{ type: "text", text: JSON.stringify(answer) }],
      stop_reason: "end_turn",
      stop_sequence: null,
      usage: { input_tokens: 1, output_tokens: 1 },
    }),
  );
}).listen(4199);
