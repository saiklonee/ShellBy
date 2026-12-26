import { readFileSync } from "node:fs";
import type { Language, RunJob } from "@shellby/core/types";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { runContainer } from "worker/src/container.ts";
import { executeJob } from "worker/src/execute.ts";
import { db } from "../src/client.ts";
import { allQuestions, type Question } from "../src/questions/index.ts";
import { questions, rooms } from "../src/schema.ts";
import { seed } from "../src/seed.ts";
import { prepareTestDb } from "./prepare.ts";

const toJob = (question: Question, language: Language, code: string): RunJob => ({
  runId: question.slug,
  language,
  code,
  entrypoint: question.entrypoints[language],
  visibleTests: question.tests.filter((t) => !t.hidden),
  hiddenTests: question.tests.filter((t) => t.hidden),
});

const cases = allQuestions.flatMap((question) => [
  { slug: question.slug, question, language: "javascript" as const, file: "js" },
  { slug: question.slug, question, language: "python" as const, file: "py" },
]);

describe.concurrent.each(cases)("$slug in $language", ({ slug, question, language, file }) => {
  test("the reference solution passes", async () => {
    const code = readFileSync(new URL(`solutions/${slug}.${file}`, import.meta.url), "utf8");
    const result = await executeJob(toJob(question, language, code), runContainer);
    expect(result.tests.filter((t) => t.outcome !== "passed")).toEqual([]);
    expect(result.status).toBe("passed");
  });

  test("the starter code loads but doesn't pass", async () => {
    const result = await executeJob(toJob(question, language, question.starterCode[language]), runContainer);
    expect(["failed", "runtime_error"]).toContain(result.status);
    expect(JSON.stringify(result)).not.toMatch(/was not found|SyntaxError|IndentationError/);
  });
});

test.each(allQuestions)("$slug has enough tests with unique IDs", ({ tests }) => {
  expect(tests.filter((t) => !t.hidden)).toHaveLength(2);
  expect(tests.filter((t) => t.hidden).length).toBeGreaterThanOrEqual(4);
  expect(new Set(tests.map((t) => t.id)).size).toBe(tests.length);
});

describe("seed", () => {
  beforeAll(prepareTestDb);
  afterAll(() => db.$client.end());

  test("running it again updates questions and keeps their IDs", async () => {
    await db.delete(rooms);
    await db.delete(questions);
    await seed();
    const [before] = await db.select().from(questions).where(eq(questions.slug, "two-sum"));
    await db.update(questions).set({ title: "Old title" });
    await seed();
    const rows = await db.select().from(questions);
    expect(rows).toHaveLength(6);
    expect(rows.find((q) => q.slug === "two-sum")).toEqual(before);
  });
});
