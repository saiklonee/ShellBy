import { expect, test } from "@playwright/test";
import { checkDesign, code, readCode, replaceCode, startInterview } from "./helpers.ts";

test("the copilot explains a failed run, and its summary links to the replay", async ({ browser }) => {
  const { interviewer, candidate } = await startInterview(browser);
  const wrong = "function twoSum() {\n  return [7, 7];\n}";
  await replaceCode(candidate, wrong);
  await candidate.getByRole("button", { name: "Run tests" }).click();
  await expect(interviewer.getByText("Some tests failed")).toBeVisible({ timeout: 20_000 });

  const copilot = interviewer.getByRole("region", { name: "Copilot" });
  await copilot.getByRole("button", { name: "Explain the last run" }).click();
  await expect(copilot).toContainText("The answer is fixed.");
  await expect(copilot).toContainText("AI can be wrong. Check the linked moments.");
  await checkDesign(interviewer, "copilot-room");
  await interviewer.setViewportSize({ width: 1440, height: 900 });
  await copilot.getByRole("button", { name: "Suggest follow-ups" }).click();
  await expect(copilot).toContainText("What if the list is empty?");

  await expect(candidate.getByRole("region", { name: "Copilot" })).toHaveCount(0);
  const url = interviewer.url().replace("/rooms/", "/api/rooms/") + "/copilot";
  expect((await candidate.request.post(url, { data: { kind: "summary" } })).status()).toBe(403);

  await replaceCode(candidate, "// finished");
  await expect(code(interviewer)).toContainText("finished");
  interviewer.on("dialog", (dialog) => void dialog.accept());
  await interviewer.getByRole("button", { name: "End interview" }).click();
  await interviewer.getByRole("link", { name: "Watch the replay" }).click();
  await interviewer.waitForURL(/replay/);
  await copilot.getByRole("button", { name: "Summarise the interview" }).click();
  await expect(copilot).toContainText("The first run failed.");
  await expect(copilot).not.toContainText("This never happened."); // its evidence is made up
  const moment = copilot.getByRole("link", { name: "Moment 1" });
  await moment.click();
  await expect.poll(() => readCode(interviewer)).toBe(wrong);
  await interviewer.getByRole("button", { name: "Interview ended" }).click();
  await expect(code(interviewer)).toContainText("finished");
  await moment.click(); // the same link works twice
  await expect.poll(() => readCode(interviewer)).toBe(wrong);
  await checkDesign(interviewer, "copilot-replay");
});
