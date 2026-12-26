import { expect, test } from "@playwright/test";
import { code, readCode, replaceCode, startInterview, typeAtEnd } from "./helpers.ts";

test("a whole interview, from the link to the end", async ({ browser }) => {
  const { interviewer, candidate, network } = await startInterview(browser);

  // The interviewer opened the room before the candidate joined.
  for (const page of [interviewer, candidate]) await expect(page.getByRole("timer")).toHaveText(/^00:0/);

  network.disconnect();
  await expect(candidate.getByText("Reconnecting.")).toBeVisible();
  await Promise.all([typeAtEnd(candidate, "// offline"), typeAtEnd(interviewer, "// online")]);
  network.reconnect();
  await expect(code(interviewer)).toContainText("offline");
  await expect(code(candidate)).toContainText("online");

  await replaceCode(candidate, "function twoSum() { while (true) {} }");
  await candidate.getByRole("button", { name: "Run tests" }).click();
  for (const page of [interviewer, candidate]) {
    await expect(page.getByText("Stopped after 5 seconds. Check for an endless loop.")).toBeVisible({ timeout: 20_000 });
  }

  await expect(candidate.getByRole("button", { name: "End interview" })).toHaveCount(0);
  const answers = [false, true];
  interviewer.on("dialog", (dialog) => void (answers.shift() ? dialog.accept() : dialog.dismiss()));
  await interviewer.getByRole("button", { name: "End interview" }).click(); // answers Cancel
  await typeAtEnd(candidate, "// still open");
  await expect(code(interviewer)).toContainText("still open");
  await interviewer.getByRole("button", { name: "End interview" }).click(); // answers OK

  for (const page of [interviewer, candidate]) {
    await expect(page.getByText("This interview has ended.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Run tests" })).toBeDisabled();
    await expect(page.getByText("Stopped after 5 seconds.")).toBeVisible();
  }
  const final = await readCode(interviewer);
  await typeAtEnd(candidate, "// late");
  expect(await readCode(candidate)).toBe(final);
});
