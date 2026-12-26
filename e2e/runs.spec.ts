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
      await expect(page.getByLabel("Results", { exact: true }).getByRole("status")).toHaveText(message, { timeout: 20_000 });
    }
  };
  await run(CORRECT, "All tests passed");

  await run(`function twoSum(numbers) { console.log("<b>printed</b>"); return [7, 7]; }`, "Some tests failed");
  await candidate.getByRole("button", { name: "Output" }).click();
  await expect(candidate.getByLabel("Results", { exact: true })).toContainText("<b>printed</b>"); // text, not HTML
  await candidate.getByRole("button", { name: "Tests", exact: true }).click();
  // The interviewer sees what the hidden tests were. The candidate sees only that they failed.
  const hidden = { hasText: "Hidden test 1" };
  await expect(interviewer.getByRole("listitem").filter(hidden)).toContainText("[6,6], 12");
  await expect(candidate.getByRole("listitem").filter(hidden)).toHaveText("FailHidden test 1");

  await run("function twoSum() { while (true) {} }", "Stopped after 5 seconds. Check for an endless loop.");
});
