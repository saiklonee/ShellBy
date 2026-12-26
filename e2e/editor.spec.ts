import { expect, test } from "@playwright/test";
import { code, readCode, startInterview, typeAtEnd } from "./helpers.ts";

test("two people type at once, and a refresh keeps everything", async ({ browser }) => {
  const { interviewer, candidate } = await startInterview(browser);
  await Promise.all([typeAtEnd(interviewer, "// from Asha "), typeAtEnd(candidate, "// from Ravi ")]);
  // Letters from both can mix on one line, so compare the two windows instead of a fixed text.
  await expect.poll(async () => (await readCode(interviewer)) === (await readCode(candidate))).toBe(true);
  const before = await readCode(interviewer);
  expect(before.length).toBeGreaterThan(80);

  await candidate.reload();
  await expect.poll(() => readCode(candidate)).toBe(before);
  await expect(interviewer.getByLabel("People in the room")).toHaveText(/Asha.*Ravi|Ravi.*Asha/);
});

test("changes made while disconnected are kept and merged", async ({ browser }) => {
  const { interviewer, candidate, network } = await startInterview(browser);
  network.disconnect();
  const notice = candidate.getByText("Reconnecting. Your changes are kept on this page.");
  await expect(notice).toBeVisible();
  await typeAtEnd(candidate, "// offline");
  await interviewer.keyboard.press("Escape");
  await code(interviewer).click();
  await interviewer.keyboard.press("Control+Home");
  await interviewer.keyboard.type("// online\n");
  network.reconnect();
  await expect(notice).toBeHidden();
  for (const page of [interviewer, candidate]) {
    await expect(code(page)).toContainText("offline");
    await expect(code(page)).toContainText("online");
  }
  expect(await readCode(interviewer)).toBe(await readCode(candidate));
});

test("undo removes your own change, not the other person's", async ({ browser }) => {
  const { interviewer, candidate } = await startInterview(browser);
  await typeAtEnd(interviewer, "// keep");
  await expect(code(candidate)).toContainText("keep");
  await typeAtEnd(candidate, " drop");
  await expect(code(interviewer)).toContainText("drop");
  await candidate.keyboard.press("Control+Z");
  await expect(code(interviewer)).not.toContainText("drop");
  await expect(code(interviewer)).toContainText("keep");
});

test("someone without the cookie can't open the room", async ({ browser }) => {
  const { interviewer, link } = await startInterview(browser);
  const stranger = await (await browser.newContext()).newPage();
  await stranger.goto(interviewer.url());
  await expect(stranger.getByRole("heading", { name: "You can't open this room" })).toBeVisible();
  await stranger.goto(link);
  await expect(stranger.getByText("This interview already has a candidate.")).toBeVisible();
});
