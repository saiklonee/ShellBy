import { expect, test } from "@playwright/test";
import { WEB_URL } from "./env.ts";

for (const [name, host] of [
  ["GitHub", "github.com"],
  ["Google", "accounts.google.com"],
] as const) {
  test(`the ${name} button opens ${name}'s sign-in page`, async ({ page }) => {
    // Answers for the real site, so the test sends nothing to it.
    await page.route(`https://${host}/**`, (route) => route.fulfill({ body: "sign-in page" }));
    await page.goto("/");
    await page.getByRole("button", { name: `Sign in with ${name}` }).click();
    await page.waitForURL(`https://${host}/**`);
    const sent = new URL(page.url()).searchParams;
    expect(sent.get("client_id")).toBe(`test-${name.toLowerCase()}`);
    expect(sent.get("redirect_uri")).toBe(`${WEB_URL}/api/auth/callback/${name.toLowerCase()}`);
  });
}
