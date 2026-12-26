import type { Question } from "./index.ts";

export const validBrackets: Question = {
  slug: "valid-brackets",
  title: "Valid brackets",
  difficulty: "easy",
  prompt: `You get a string made only of the characters ( ) [ ] { }.

Return true if every bracket is closed by the same kind of bracket and in the right order. Otherwise return false. An empty string is valid.

Example: "([])" is valid, but "([)]" is not, because the round bracket closes too early.`,
  entrypoints: { javascript: "validBrackets", python: "valid_brackets" },
  starterCode: {
    javascript: "function validBrackets(text) {\n  // Your code here\n}\n",
    python: "def valid_brackets(text):\n    # Your code here\n    pass\n",
  },
  tests: [
    { id: "v1", args: ["([])"], expected: true, hidden: false },
    { id: "v2", args: ["([)]"], expected: false, hidden: false },
    { id: "h1", args: [""], expected: true, hidden: true },
    { id: "h2", args: ["((("], expected: false, hidden: true },
    { id: "h3", args: ["]"], expected: false, hidden: true },
    { id: "h4", args: ["{[()()]}[]"], expected: true, hidden: true },
    { id: "h5", args: ["()}"], expected: false, hidden: true },
  ],
};
