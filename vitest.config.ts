import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Each file starts several containers at once, so files take turns.
    fileParallelism: false,
    testTimeout: 30_000,
  },
});
