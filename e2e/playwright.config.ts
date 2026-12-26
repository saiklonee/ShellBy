import { defineConfig } from "@playwright/test";
import { env, WEB_URL } from "./env.ts";

Object.assign(process.env, env);

export default defineConfig({
  outputDir: "../test-results",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  workers: 2,
  fullyParallel: true,
  // Edge is part of Windows, so there is no browser to download.
  use: { baseURL: WEB_URL, channel: process.platform === "win32" ? "msedge" : undefined, trace: "retain-on-failure" },
  webServer: [
    { command: "node fake-claude.ts", port: 4199 },
    { command: "node node_modules/next/dist/bin/next start -p 3100", cwd: "../apps/web", url: WEB_URL, env },
    { command: "node ../apps/sync/src/server.ts", port: 4100, env },
    { command: "node ../apps/worker/src/worker.ts", wait: { stdout: /Worker ready/ }, env },
  ],
});
