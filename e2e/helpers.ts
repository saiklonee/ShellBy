import { createHmac, randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { type Browser, expect, type Page } from "@playwright/test";
import { session, user } from "@shellby/db/auth-schema";
import { db } from "@shellby/db/client";
import { env, WEB_URL } from "./env.ts";

/** Signs in without GitHub: adds the session a real sign-in would, and signs its cookie. */
export async function signIn(browser: Browser) {
  const id = randomUUID();
  const token = randomUUID();
  await db.insert(user).values({ id, name: "Asha", email: `${id}@example.com` });
  await db.insert(session).values({ id, userId: id, token, expiresAt: new Date(Date.now() + 3_600_000), updatedAt: new Date() });
  const signature = createHmac("sha256", env.BETTER_AUTH_SECRET).update(token).digest("base64");
  const context = await browser.newContext();
  await context.addCookies([
    { name: "better-auth.session_token", value: encodeURIComponent(`${token}.${signature}`), url: WEB_URL },
  ]);
  return context.newPage();
}

/** Creates a room and joins it, through the pages people use. */
export async function startInterview(browser: Browser) {
  const interviewer = await signIn(browser);
  await interviewer.goto("/");
  await interviewer.getByRole("link", { name: "New room" }).click();
  await interviewer.getByText("Two sum").click();
  await interviewer.getByRole("button", { name: "Create room" }).click();
  const link = await interviewer.getByLabel("Candidate link").inputValue();
  await interviewer.getByRole("link", { name: "Open room" }).click();

  const candidate = await (await browser.newContext()).newPage();
  const network = await breakableNetwork(candidate);
  await candidate.goto(link);
  await candidate.getByLabel("Your name").fill("Ravi");
  await candidate.getByRole("button", { name: "Join interview" }).click();
  for (const page of [interviewer, candidate]) await expect(code(page)).toContainText("function twoSum");
  return { interviewer, candidate, link, network };
}

export const code = (page: Page) => page.getByTestId("editor").locator(".view-lines");

/** Types at the end of the shared code. */
export async function typeAtEnd(page: Page, text: string) {
  await code(page).click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type(text, { delay: 20 });
}

/** Pastes over all the code. Typing it would let the editor add closing brackets of its own. */
export async function replaceCode(page: Page, text: string) {
  await code(page).click();
  await page.keyboard.press("Control+A");
  await page.evaluate((pasted) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", pasted);
    document.activeElement!.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
  }, text);
  await expect.poll(() => readCode(page)).toBe(text);
}

/** The shared code as one string, with Monaco's special spaces turned back into normal ones. */
export const readCode = async (page: Page) => (await code(page).innerText()).replaceAll("\u00a0", " ");

/** Lets a test cut this page's live connection and bring it back. */
async function breakableNetwork(page: Page) {
  let broken = false;
  const cut: (() => void)[] = [];
  await page.routeWebSocket(env.SYNC_URL, (socket) => {
    if (broken) return void socket.close();
    const server = socket.connectToServer();
    cut.push(() => {
      void socket.close();
      void server.close();
    });
  });
  return {
    disconnect() {
      broken = true;
      for (const close of cut.splice(0)) close();
    },
    reconnect: () => void (broken = false),
  };
}

/** Checks a page at every width for things cut off sideways and for accessibility problems. */
export async function checkDesign(page: Page, name: string) {
  for (const width of [1440, 900, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    // Polls, because the code editor takes one frame to follow a new window size.
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    await expect.poll(overflow, `${name} at ${width} is too wide`).toBeLessThanOrEqual(0);
    const { violations } = await new AxeBuilder({ page }).analyze();
    const serious = violations.filter(({ impact }) => impact === "serious" || impact === "critical");
    expect(serious.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`), `${name} at ${width}`).toEqual([]);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}-${width}.png` });
  }
}
