import type { Question } from "./index.ts";

export const courseOrderPossible: Question = {
  slug: "course-order-possible",
  title: "Course order",
  difficulty: "medium",
  prompt: `A school has courses numbered from 0 to count - 1. You also get a list of rules. Each rule [course, before] means that "before" must be finished before "course" can start.

Return true if there is an order that finishes every course, and false if there isn't.

Example: with 2 courses and rules [[1, 0]], return true: take 0, then 1. With rules [[1, 0], [0, 1]], return false, because each course waits for the other.`,
  entrypoints: { javascript: "courseOrderPossible", python: "course_order_possible" },
  starterCode: {
    javascript: "function courseOrderPossible(count, rules) {\n  // Your code here\n}\n",
    python: "def course_order_possible(count, rules):\n    # Your code here\n    pass\n",
  },
  tests: [
    { id: "v1", args: [2, [[1, 0]]], expected: true, hidden: false },
    { id: "v2", args: [2, [[1, 0], [0, 1]]], expected: false, hidden: false },
    { id: "h1", args: [3, []], expected: true, hidden: true },
    { id: "h2", args: [4, [[1, 0], [2, 0], [3, 1], [3, 2]]], expected: true, hidden: true },
    { id: "h3", args: [5, [[1, 0], [2, 1], [3, 2], [1, 3]]], expected: false, hidden: true },
    { id: "h4", args: [1, [[0, 0]]], expected: false, hidden: true },
    { id: "h5", args: [3, [[1, 0], [1, 0], [2, 1]]], expected: true, hidden: true },
  ],
};
