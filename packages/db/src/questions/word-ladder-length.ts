import type { Question } from "./index.ts";

export const wordLadderLength: Question = {
  slug: "word-ladder-length",
  title: "Word ladder",
  difficulty: "hard",
  prompt: `You get a start word, an end word and a list of allowed words. All words have the same length and use lowercase letters. The start and end words are different.

In one step you may change exactly one letter, and the new word must be in the list. The end word must be in the list too. The start word doesn't have to be.

Return how many words the shortest path from start to end contains, counting both of them. Return 0 if there is no path.

Example: from "cat" to "dog" with ["cot", "cog", "dog"], return 4: cat, cot, cog, dog.`,
  entrypoints: { javascript: "wordLadderLength", python: "word_ladder_length" },
  starterCode: {
    javascript: "function wordLadderLength(start, end, words) {\n  // Your code here\n}\n",
    python: "def word_ladder_length(start, end, words):\n    # Your code here\n    pass\n",
  },
  tests: [
    { id: "v1", args: ["cat", "dog", ["cot", "cog", "dog"]], expected: 4, hidden: false },
    { id: "v2", args: ["cat", "dog", ["cot", "cog"]], expected: 0, hidden: false },
    { id: "h1", args: ["a", "c", ["a", "b", "c"]], expected: 2, hidden: true },
    { id: "h2", args: ["lead", "gold", ["load", "goad", "gold", "mold", "bead"]], expected: 4, hidden: true },
    { id: "h3", args: ["cat", "dog", ["cot", "dot", "dog", "cut", "cog"]], expected: 4, hidden: true },
    { id: "h4", args: ["aaa", "bbb", ["aab", "bba", "bbb"]], expected: 0, hidden: true },
    { id: "h5", args: ["ab", "cd", []], expected: 0, hidden: true },
  ],
};
