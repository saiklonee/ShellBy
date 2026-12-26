import type { questions } from "../schema.ts";
import { courseOrderPossible } from "./course-order-possible.ts";
import { lruCacheOperations } from "./lru-cache-operations.ts";
import { mergeIntervals } from "./merge-intervals.ts";
import { twoSum } from "./two-sum.ts";
import { validBrackets } from "./valid-brackets.ts";
import { wordLadderLength } from "./word-ladder-length.ts";

export type Question = Omit<typeof questions.$inferInsert, "id">;

export const allQuestions = [
  twoSum,
  validBrackets,
  mergeIntervals,
  lruCacheOperations,
  courseOrderPossible,
  wordLadderLength,
];
