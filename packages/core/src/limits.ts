// The only place limits are defined. Everything else imports them.
export const LIMITS = {
  /** Shared by the visible and hidden containers of one run. */
  runMs: 5_000,
  /** Slower than this is Shellby's fault, not the candidate's. */
  startupMs: 10_000,
  memoryBytes: 256 * 1024 * 1024,
  cpus: 1,
  processes: 64,
  /** Per container. */
  outputBytes: 64 * 1024,
  codeBytes: 64 * 1024,
  tmpBytes: 16 * 1024 * 1024,
  activeRunsPerRoom: 1,
  runsPerRoomPerMinute: 10,
  /** Only for Shellby's own errors. */
  retries: 1,
  aiRequestsPerRoom: 20,
  /** About 150,000 tokens. */
  aiInputCharacters: 500_000,
} as const;
