import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { replaceCode, signIn, startInterview } from "./helpers.ts";

/** Checks a page at every width for things cut off sideways and for accessibility problems. */
async function check(page: Page, name: string) {
  for (const width of [1440, 900, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `${name} at ${width} is too wide`).toBeLessThanOrEqual(0);
    const { violations } = await new AxeBuilder({ page }).analyze();
    const serious = violations.filter(({ impact }) => impact === "serious" || impact === "critical");
    expect(serious.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`), `${name} at ${width}`).toEqual([]);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}-${width}.png` });
  }
}

test("start, error, join and list pages", async ({ browser, page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Shellby" })).toBeVisible();
  await check(page, "start");
  await page.goto("/join/wrong");
  await check(page, "bad-link");
  await page.goto("/nowhere");
  await check(page, "not-found");
  const interviewer = await signIn(browser);
  await interviewer.goto("/");
  await check(interviewer, "empty-list");
  await interviewer.getByRole("link", { name: "New room" }).click();
  await interviewer.getByText("Two sum").click();
  await check(interviewer, "new-room");
  await interviewer.getByRole("button", { name: "Create room" }).click();
  await page.goto(await interviewer.getByLabel("Candidate link").inputValue());
  await expect(page.getByText("Your code and run results are saved for the interviewer, who may use AI to summarise them.")).toBeVisible();
  await check(page, "join");
  await interviewer.goto("/");
  await check(interviewer, "list");
});

test("the room", async ({ browser }) => {
  const { interviewer, candidate } = await startInterview(browser);
  await replaceCode(candidate, `function twoSum(numbers, target) {
  // Check every pair
  for (let i = 0; i < numbers.length; i++) {
    for (let j = i + 1; j < numbers.length; j++) {
      if (numbers[i] + numbers[j] >= target) return [i, j];
    }
  }
}`);
  await candidate.getByRole("button", { name: "Run tests" }).click();
  for (const page of [interviewer, candidate]) await expect(page.getByText("Some tests failed")).toBeVisible();
  await check(interviewer, "room-interviewer");
  await check(candidate, "room-candidate"); // running switched this window to Results
  await candidate.getByRole("button", { name: "Code", exact: true }).click();
  await check(candidate, "room-code");
});

test("Peek stands still for people who prefer less motion", async ({ browser }) => {
  const { interviewer, candidate } = await startInterview(browser);
  await candidate.emulateMedia({ reducedMotion: "reduce" });
  await replaceCode(candidate, "function twoSum() { while (true) {} }");
  await candidate.getByRole("button", { name: "Run tests" }).click();
  const moving = (page: Page) => page.locator(".peek-look").evaluate((eyes) => eyes.getAnimations().length);
  expect(await moving(interviewer)).toBe(1);
  expect(await moving(candidate)).toBe(0);
});
