/** The browser tests use their own database, Redis number and ports. */
export const WEB_URL = "http://localhost:3100";
export const env = {
  DATABASE_URL: "postgres://shellby:shellby@localhost:5432/shellby_e2e_test",
  REDIS_URL: "redis://localhost:6379/3",
  BETTER_AUTH_URL: WEB_URL,
  BETTER_AUTH_SECRET: "only-for-browser-tests-on-this-computer",
  GITHUB_CLIENT_ID: "test-github",
  GITHUB_CLIENT_SECRET: "not-a-real-secret",
  GOOGLE_CLIENT_ID: "test-google",
  GOOGLE_CLIENT_SECRET: "not-a-real-secret",
  SYNC_SECRET: "only-for-browser-tests",
  SYNC_PORT: "4100",
  SYNC_URL: "ws://localhost:4100",
  // e2e/fake-claude.ts, so the tests never cost money
  ANTHROPIC_BASE_URL: "http://localhost:4199",
  ANTHROPIC_API_KEY: "not-a-real-key",
  ANTHROPIC_MODEL: "fake",
  WORKER_ID: "e2e",
  WORKER_CONCURRENCY: "2",
};
