import { sql } from "drizzle-orm";
import { db } from "./client.ts";
import { allQuestions } from "./questions/index.ts";
import { questions } from "./schema.ts";

/** Safe to run again: existing questions are updated and keep their IDs. */
export async function seed() {
  await db
    .insert(questions)
    .values(allQuestions)
    .onConflictDoUpdate({
      target: questions.slug,
      set: {
        title: sql`excluded.title`,
        prompt: sql`excluded.prompt`,
        difficulty: sql`excluded.difficulty`,
        entrypoints: sql`excluded.entrypoints`,
        starterCode: sql`excluded.starter_code`,
        tests: sql`excluded.tests`,
      },
    });
}

if (import.meta.main) {
  await seed();
  console.log(`Saved ${allQuestions.length} questions`);
  await db.$client.end();
}
