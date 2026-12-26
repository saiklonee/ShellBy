import { afterEach, expect, test, vi } from "vitest";
import { signSyncPass, type SyncPass, verifySyncPass } from "../src/sync-pass.ts";

const pass: SyncPass = { roomId: "r1", role: "candidate", name: "Ravi 🙂", session: "abc" };
afterEach(() => vi.useRealTimers());

test("accepts its own pass", () => {
  expect(verifySyncPass(signSyncPass(pass, "secret"), "secret")).toEqual(pass);
});

test("refuses a pass after 60 seconds", () => {
  vi.useFakeTimers();
  const token = signSyncPass(pass, "secret");
  vi.advanceTimersByTime(59_000);
  expect(verifySyncPass(token, "secret")).not.toBeNull();
  vi.advanceTimersByTime(2_000);
  expect(verifySyncPass(token, "secret")).toBeNull();
});

test("refuses changed, foreign and broken passes", () => {
  const token = signSyncPass(pass, "secret");
  const [, signature] = token.split(".");
  const forged = Buffer.from(JSON.stringify({ ...pass, role: "interviewer", expiresAt: Date.now() + 1e6 }));
  expect(verifySyncPass(token, "another secret")).toBeNull();
  expect(verifySyncPass(`${forged.toString("base64url")}.${signature}`, "secret")).toBeNull();
  for (const bad of ["", ".", "a.b", "a"]) expect(verifySyncPass(bad, "secret")).toBeNull();
});

test("never works with an empty secret", () => {
  expect(() => signSyncPass(pass, "")).toThrow("SYNC_SECRET");
  expect(() => verifySyncPass("a.b", "")).toThrow("SYNC_SECRET");
});
