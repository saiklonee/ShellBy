import type { Question } from "./index.ts";

export const twoSum: Question = {
  slug: "two-sum",
  title: "Two sum",
  difficulty: "easy",
  prompt: `You get a list of whole numbers and a target. Exactly one pair of different positions holds two numbers that add up to the target.

Return those two positions, smaller one first. Positions start at 0.

Example: for numbers [4, 9, 1] and target 5, return [0, 2], because 4 + 1 = 5.`,
  entrypoints: { javascript: "twoSum", python: "two_sum" },
  starterCode: {
    javascript: "function twoSum(numbers, target) {\n  // Your code here\n}\n",
    python: "def two_sum(numbers, target):\n    # Your code here\n    pass\n",
  },
  tests: [
    { id: "v1", args: [[4, 9, 1], 5], expected: [0, 2], hidden: false },
    { id: "v2", args: [[3, 8, 5, 10], 13], expected: [1, 2], hidden: false },
    { id: "h1", args: [[6, 6], 12], expected: [0, 1], hidden: true },
    { id: "h2", args: [[-4, 7, 11, -9], -13], expected: [0, 3], hidden: true },
    { id: "h3", args: [[5, 0, 3, 0], 0], expected: [1, 3], hidden: true },
    { id: "h4", args: [[5, 1, 9], 10], expected: [1, 2], hidden: true },
    // The two largest numbers, so a slow solution checks every pair.
    { id: "h5", args: [Array.from({ length: 3000 }, (_, i) => i * 2), 11994], expected: [2998, 2999], hidden: true },
  ],
};
