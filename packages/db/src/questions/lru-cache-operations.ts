import type { Question } from "./index.ts";

export const lruCacheOperations: Question = {
  slug: "lru-cache-operations",
  title: "Least recently used cache",
  difficulty: "medium",
  prompt: `Build a cache that holds at most "capacity" keys. When it is full and a new key arrives, it drops the key that was used longest ago. Both reading and writing a key count as using it. Capacity is at least 1.

You get the capacity and a list of operations to run in order:
- ["put", key, value] stores the value, replacing any old one. Its output is null (None in Python).
- ["get", key] outputs the stored value, or -1 if the key isn't there.

Return the list of outputs, one per operation.

Example: with capacity 1 and operations [["put", 1, 10], ["put", 2, 20], ["get", 1]], return [null, null, -1].`,
  entrypoints: { javascript: "lruCacheOperations", python: "lru_cache_operations" },
  starterCode: {
    javascript: "function lruCacheOperations(capacity, operations) {\n  // Your code here\n}\n",
    python: "def lru_cache_operations(capacity, operations):\n    # Your code here\n    pass\n",
  },
  tests: [
    {
      id: "v1",
      args: [1, [["put", 1, 10], ["put", 2, 20], ["get", 1]]],
      expected: [null, null, -1],
      hidden: false,
    },
    {
      id: "v2",
      args: [2, [["put", 1, 10], ["put", 2, 20], ["get", 1], ["put", 3, 30], ["get", 2], ["get", 1]]],
      expected: [null, null, 10, null, -1, 10],
      hidden: false,
    },
    { id: "h1", args: [3, []], expected: [], hidden: true },
    { id: "h2", args: [2, [["get", 5]]], expected: [-1], hidden: true },
    {
      id: "h3", // rewriting a key replaces its value and counts as using it
      args: [2, [["put", 1, 1], ["put", 2, 2], ["put", 1, 9], ["put", 3, 3], ["get", 1], ["get", 2]]],
      expected: [null, null, null, null, 9, -1],
      hidden: true,
    },
    {
      id: "h4", // a failed read must not count as using a key
      args: [2, [["put", 1, 1], ["put", 2, 2], ["get", 7], ["put", 3, 3], ["get", 1], ["get", 2], ["get", 3]]],
      expected: [null, null, -1, null, -1, 2, 3],
      hidden: true,
    },
    {
      id: "h5", // 0 is a real value, not a missing one
      args: [2, [["put", 0, 0], ["get", 0], ["put", 1, 5], ["put", 2, 6], ["get", 0]]],
      expected: [null, 0, null, null, -1],
      hidden: true,
    },
  ],
};
