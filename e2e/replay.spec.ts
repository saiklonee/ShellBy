import { expect, test } from "@playwright/test";
import { checkDesign, code, readCode, replaceCode, startInterview } from "./helpers.ts";

test("the interviewer replays an interview and jumps to a failed run", async ({ browser }) => {
  const { interviewer, candidate } = await startInterview(browser);
  const wrong = "function twoSum() {\n  return [7, 7];\n}";
  await replaceCode(candidate, wrong);
  await candidate.getByRole("button", { name: "Run tests" }).click();
  await expect(interviewer.getByText("Some tests failed")).toBeVisible({ timeout: 20_000 });
  await replaceCode(candidate, "// finished");
  await expect(code(interviewer)).toContainText("finished");
  interviewer.on("dialog", (dialog) => void dialog.accept());
  await interviewer.getByRole("button", { name: "End interview" }).click();
  await interviewer.getByRole("link", { name: "Watch the replay" }).click();

  await expect(code(interviewer)).toContainText("Your code here"); // the start
  await interviewer.getByRole("button", { name: /Run: Some tests failed/ }).click();
  await expect.poll(() => readCode(interviewer)).toBe(wrong);
  await expect(interviewer.getByRole("listitem").filter({ hasText: "Hidden test 1" })).toContainText("[6,6], 12");
  await checkDesign(interviewer, "replay");

  await interviewer.getByRole("button", { name: "8x" }).click();
  await interviewer.getByRole("button", { name: "Play" }).click();
  await expect(code(interviewer)).toContainText("finished");
  await expect(interviewer.getByRole("button", { name: "Play" })).toBeVisible(); // stops at the end

  await candidate.goto(interviewer.url());
  await expect(candidate.getByRole("heading", { name: "You can't open this replay" })).toBeVisible();
  const answer = await candidate.request.get(interviewer.url().replace("/rooms/", "/api/rooms/"));
  expect(answer.status()).toBe(403);
});
