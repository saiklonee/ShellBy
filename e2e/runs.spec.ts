import { expect, test } from "@playwright/test";
import { replaceCode, startInterview } from "./helpers.ts";

const CORRECT = `function twoSum(numbers, target) {
  const seen = new Map();
  for (let i = 0; i < numbers.length; i++) {
    if (seen.has(target - numbers[i])) return [seen.get(target - numbers[i]), i];
    seen.set(numbers[i], i);
  }
}`;

test("both people see a correct, a wrong and an endless answer", async ({ browser }) => {
  const { interviewer, candidate } = await startInterview(browser);
  const run = async (code: string, message: string) => {
    await replaceCode(candidate, code);
    await candidate.getByRole("button", { name: "Run tests" }).click();
    for (const page of [interviewer, candidate]) {
      await expect(page.getByLabel("Results").getByRole("status")).toHaveText(message, { timeout: 20_000 });
    }
  };
  await run(CORRECT, "All tests passed");

  await run(`function twoSum(numbers) { console.log("<b>printed</b>"); return [7, 7]; }`, "Some tests failed");
  await expect(candidate.getByLabel("Results")).toContainText("<b>printed</b>"); // text, not HTML
  // The interviewer sees what the hidden tests were. The candidate sees only that they failed.
  await expect(interviewer.getByRole("listitem").filter({ hasText: "Hidden test 3" })).toContainText("[6,6], 12");
  await expect(candidate.getByRole("listitem").filter({ hasText: "Hidden test 3" })).toHaveText("Hidden test 3: Failed");

  await run("function twoSum() { while (true) {} }", "Stopped after 5 seconds. Check for an endless loop.");
});
