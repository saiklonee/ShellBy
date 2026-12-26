import { afterEach, expect, test, vi } from "vitest";

afterEach(() => vi.unstubAllEnvs());

async function namesWith(keys: Record<string, string>) {
  for (const provider of ["GITHUB", "GOOGLE"]) {
    for (const part of ["CLIENT_ID", "CLIENT_SECRET"]) {
      const name = `${provider}_${part}`;
      vi.stubEnv(name, keys[name] ?? "");
    }
  }
  vi.resetModules();
  const { auth, signInOptions } = await import("../lib/auth.ts");
  expect(Object.keys(auth.options.socialProviders)).toEqual(signInOptions.map(({ id }) => id));
  return signInOptions.map(({ name }) => name);
}

const github = { GITHUB_CLIENT_ID: "a", GITHUB_CLIENT_SECRET: "b" };
const google = { GOOGLE_CLIENT_ID: "c", GOOGLE_CLIENT_SECRET: "d" };

test("offers only the ways to sign in that have both keys", async () => {
  expect(await namesWith({ ...github, ...google })).toEqual(["GitHub", "Google"]);
  expect(await namesWith(google)).toEqual(["Google"]);
  expect(await namesWith({ ...github, GOOGLE_CLIENT_ID: "c" })).toEqual(["GitHub"]);
  expect(await namesWith({})).toEqual([]);
});
