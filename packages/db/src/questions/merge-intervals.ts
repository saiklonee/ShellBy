import type { Question } from "./index.ts";

export const mergeIntervals: Question = {
  slug: "merge-intervals",
  title: "Merge intervals",
  difficulty: "medium",
  prompt: `You get a list of intervals. Each one is [start, end], and start is never greater than end. The list can be in any order.

Join all intervals that overlap or touch, and return the result sorted by start.

Example: for [[1, 4], [8, 9], [3, 6]], return [[1, 6], [8, 9]]. Intervals such as [1, 2] and [2, 5] touch, so they become [1, 5].`,
  entrypoints: { javascript: "mergeIntervals", python: "merge_intervals" },
  starterCode: {
    javascript: "function mergeIntervals(intervals) {\n  // Your code here\n}\n",
    python: "def merge_intervals(intervals):\n    # Your code here\n    pass\n",
  },
  tests: [
    { id: "v1", args: [[[1, 4], [8, 9], [3, 6]]], expected: [[1, 6], [8, 9]], hidden: false },
    { id: "v2", args: [[[1, 2], [2, 5]]], expected: [[1, 5]], hidden: false },
    { id: "h1", args: [[]], expected: [], hidden: true },
    { id: "h2", args: [[[2, 10], [3, 4], [5, 6]]], expected: [[2, 10]], hidden: true },
    { id: "h3", args: [[[10, 12], [-5, -1], [2, 3]]], expected: [[-5, -1], [2, 3], [10, 12]], hidden: true },
    { id: "h4", args: [[[9, 11], [100, 110], [10, 20]]], expected: [[9, 20], [100, 110]], hidden: true },
    { id: "h5", args: [[[1, 1], [1, 1], [2, 2]]], expected: [[1, 1], [2, 2]], hidden: true },
  ],
};
