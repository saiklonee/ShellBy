import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["**/*.test.ts"], // e2e/*.spec.ts belongs to Playwright
    // Each file starts several containers at once, so files take turns.
    fileParallelism: false,
    testTimeout: 30_000,
    // Never the development database.
    env: {
      DATABASE_URL: "postgres://shellby:shellby@localhost:5432/shellby_test",
      REDIS_URL: "redis://localhost:6379/1",
    },
  },
});
