# Shellby Implementation Plan

> **For agentic workers:** Implement this plan task by task, in order. If the superpowers plugin is installed, use `superpowers:executing-plans`. Steps use checkboxes (`- [ ]`): tick each one when it is done. **Stop at every phase gate, show the human the demo, and wait for their go-ahead.**

**Goal:** Build a live coding interview room where two people share one editor and any code they run stays locked inside its own container.

**Architecture:** A Next.js website, a live-sync server, PostgreSQL and Redis run on the app server. Runs go through a Redis queue to a separate runner server, where a worker starts locked Docker containers. The runner has no database access and returns results through the queue.

**Tech stack:** TypeScript, Next.js, React, Tailwind CSS, Monaco, Yjs, Hocuspocus, PostgreSQL, Drizzle, Redis, BullMQ, Docker, gVisor, Vitest, Playwright, Claude API.

**Spec:** Part 1 of this file. Part 2 is the build.

---

## How to use this file (for the human)

1. Install Node.js (24 LTS or newer LTS), pnpm, Git and Docker Desktop. On Windows, turn on WSL 2 for Docker.
2. Make an empty folder named `shellby`, and put this file in it.
3. Open Claude Code in that folder and paste:

   > Read SHELLBY_PLAN.md completely. Build Phase 1 only, task by task, writing the tests first. Run the tests and show me real output. Commit after every task. Stop at the phase gate, show me the demo, and explain what you built and why in simple words. Do not start Phase 2 until I say so.

4. At each gate, try the demo yourself and answer the "Can you explain it?" questions without looking at the code. Then say: "Phase 1 approved. Build Phase 2."

| Needed from you | When |
|---|---|
| Docker Desktop running | Phase 1 |
| GitHub OAuth app (client ID and secret) | Phase 3 |
| Two small Linux servers and a domain (paid) | Phase 4 |
| Claude API key (paid by use) | Phase 6 |

Put secrets in `.env` yourself. Never paste them into chat or commit them.

---

# Part 1: Spec

## What Shellby does

1. The interviewer signs in with GitHub, creates a room and picks a question.
2. Shellby makes a private link. It works until 24 hours after the interview ends, or for 7 days if the interview never starts.
3. The candidate opens the link and enters a name. No account is needed.
4. Both type in one editor and see each other's cursors.
5. Either person presses Run. Both see waiting, running, then the result.
6. Visible tests show input, expected and actual. Hidden tests show the candidate only pass or fail.
7. The interviewer ends the room, and the code becomes read-only.
8. Later phases add replay, scoring and an AI copilot for the interviewer.

**Version 1 is Phases 1 to 4.** Phases 5 and 6 come after it is live.

**Not being built:** video calls, payments, company accounts, calendar links, languages beyond JavaScript and Python.

**Later, not in this plan:** turning a job description into questions, and AI-written questions with human approval.

**Failure would look like:** claiming numbers nobody measured, AI that recommends who to hire, or many features around a weak code runner.

## Tech stack

Package versions were the latest on npm on 26 December 2026. Use these major versions, commit the lockfile, and read the installed version's own docs before using its API.

| Part | Choice | Version | Why |
|---|---|---|---|
| Language | TypeScript, strict mode | The version `create-next-app` installs | One language everywhere |
| Workspace | pnpm workspaces | 12 | Shared code between three apps |
| Website and API | Next.js App Router, React | 16, 19 | Pages and API in one app |
| Styling | Tailwind CSS | 4 | Fast, consistent design tokens |
| Editor | Monaco, `@monaco-editor/react` | 0.58, 4.7 | The editor behind VS Code |
| Shared editing | Yjs, `y-monaco` | 13.6, 0.1 | Merges edits after a disconnect |
| Sync server | Hocuspocus | 4 | WebSocket server for Yjs, with sign-in hooks |
| Sign-in | Better Auth, GitHub only | 1.7 | Interviewer accounts |
| Database | PostgreSQL | 17 | Related data and strict rules |
| Database access | Drizzle ORM, drizzle-kit | 0.45, 0.31 | Typed queries and migrations |
| Queue | Redis, BullMQ | 8, 6 | Bursts, retries, crashed workers |
| Containers | Docker through `dockerode` | 5 | Start, limit and delete containers |
| Extra isolation | gVisor (`runsc`) | Current release | Second barrier around candidate code |
| Validation | Zod | 4 | Checks all outside data |
| Logs | Pino | 10 | Structured logs |
| Tests | Vitest, Playwright | 5, 1.66 | Unit, integration and browser tests |
| AI | `@anthropic-ai/sdk` | 1 | Interviewer copilot |
| Hosting | Two Ubuntu servers, Docker Compose, Caddy | Current LTS | Runner stays separate, HTTPS is automatic |

## System

```
Interviewer browser        Candidate browser
        \                        /
   +-------------- App server ---------------+
   |  web (Next.js)   sync (Hocuspocus)      |
   |  PostgreSQL      Redis                  |
   +------ job ----------------- result -----+
              |                    ^
   +----------v-- Runner server ---+---------+
   |  worker  <-->  locked containers        |
   +-----------------------------------------+
```

- `web` saves a run, then adds it to the queue.
- `worker` takes the job, runs it, and returns the result through BullMQ.
- `sync` listens for finished jobs, saves the result, and tells the room that the run changed.
- Each browser then fetches the run from `web`, which decides what that person may see.

## Global constraints

**Safety**
- Candidate code runs only inside a container started by `worker`. Never use `eval`, `vm` or a child process in `web` or `sync`.
- The runner server never gets the database URL, sign-in secrets or the AI key.
- Expected answers never enter a container.
- Visible and hidden tests run in separate containers. Output from the hidden container never reaches the candidate.
- Broadcast only `{ type: "run-changed", runId }` to a room, never results.
- Check room access on the server for every API call and every sync connection.

**Limits** (starting values, kept only in `packages/core/src/limits.ts`)

| Limit | Value |
|---|---|
| Running time | 5,000 ms per run, across both containers |
| Container start-up | 10,000 ms, then it is Shellby's error |
| Memory | 256 MB, swap off |
| CPU | 1 core |
| Processes | 64 |
| Output | 64 KB per container |
| Code size | 64 KB |
| Temporary space | 16 MB at `/tmp` |
| Active runs | 1 per room |
| Run rate | 10 per room per minute |
| Retries | 1, only for Shellby's own errors |

**Honesty**
- `BENCHMARKS.md` holds only numbers printed by scripts in this repo, with the date and machine.
- The AI never scores a candidate or says whether to hire.
- The join page says: "Your code and run results are saved for the interviewer, who may use AI to summarise them."

**Code**
- Tests first. One commit per task. Files stay focused on one job.
- Check every API input with Zod.
- Copy uses sentence case and plain words.

## Data

| Table | Columns that matter |
|---|---|
| Better Auth tables | Generated by its CLI |
| `questions` | `id`, `slug` unique, `title`, `prompt`, `difficulty`, `entrypoints` (function name per language), `starter_code` (per language), `tests` (`id`, `args`, `expected`, `hidden`) |
| `rooms` | `id`, `interviewer_id`, `question_id`, `status` (`waiting`, `live`, `ended`), `invite_hash` unique, `candidate_name`, `candidate_session_hash`, `ydoc` bytes, `created_at`, `started_at`, `ended_at` |
| `runs` | `id`, `room_id`, `requested_by` (`interviewer`, `candidate`), `language`, `code`, `status`, `result` JSON, `created_at`, `finished_at` |
| `room_events` (Phase 5) | `room_id`, `seq`, `at`, `kind`, `payload` |
| `scorecards` (Phase 5) | `room_id` unique, `ratings` JSON, `notes` |
| `ai_outputs` (Phase 6) | `room_id`, `kind`, `input_hash`, `output` JSON, `model`, `created_at` |

A partial unique index on `runs(room_id)` where status is `queued` or `running` enforces one active run. Deleting a room deletes everything linked to it.

## Look

Quiet and premium: lots of space, thin lines, one accent colour. No gradients, glow, glass effects or decorative icons.

| Token | Light | Dark (editor area) |
|---|---|---|
| `bg` | `#F5F3EE` | `#191731` |
| `surface` | `#FCFBF8` | `#211F3D` |
| `ink` | `#191731` | `#F5F3EE` |
| `muted` | `#5F5C73` | `#B5B1CC` |
| `line` | `#E2DED5` | `#34315A` |
| `accent` | `#4B3FD1` | `#A79FFF` |
| `pass` | `#1F7A4D` | `#6FD3A0` |
| `fail` | `#B3372F` | `#FF9A8F` |

Fonts: Instrument Sans for the interface, JetBrains Mono for code. Corners 8 px, main button filled with `ink`.

**Peek, the mascot.** Use this exact shape. Only the eyes change.

```svg
<svg viewBox="-60 -62 120 120" xmlns="http://www.w3.org/2000/svg">
  <path fill="#191731" d="M-54 40V-2C-54-34-31-56 0-56C31-56 54-34 54-2V40C54 47 49 52 42 52H-42C-49 52-54 47-54 40Z"/>
  <rect x="-35" y="6" width="70" height="26" rx="13" fill="#F5F3EE"/>
  <circle cx="-13" cy="19" r="6" fill="#4B3FD1"/>
  <circle cx="13" cy="19" r="6" fill="#4B3FD1"/>
</svg>
```

| Mood | Eyes |
|---|---|
| `idle` | As above |
| `running` | Both circles slide 8 left and right, 1.6 s loop |
| `passed` | Curves `M-20 22Q-13 12-6 22` and `M6 22Q13 12 20 22`, no fill, accent stroke 5, round ends |
| `stopped` | No opening or circles, only a line `M-32 19H32`, ivory stroke 6, round ends |

On dark, use an ivory shell, an ink opening and `#A79FFF` eyes. Peek appears in the logo, run status, loading and empty screens, never beside scores or feedback. Motion stops under `prefers-reduced-motion`.

**Interview room, desktop**

```
+--------------------------------------------------------------+
| Peek Shellby   Two sum    00:24:10    Asha, Ravi   End       |
+--------------------+-----------------------------------------+
| Question           | JavaScript v                     Run    |
| Prompt             |                                         |
| Examples           | shared editor                           |
|                    |                                         |
|                    +-----------------------------------------+
|                    | Tests | Output             Peek: status |
|                    | Pass  Test 1                            |
|                    | Fail  Test 2  expected 3, got 2         |
|                    | Pass  Hidden 1                          |
+--------------------+-----------------------------------------+
```

Below 900 px wide, use tabs for Question, Code and Results. Everything works by keyboard, focus is visible, and pass or fail is always written as a word as well as a colour.

## Files

```
shellby/
  package.json  pnpm-workspace.yaml  compose.yaml  .env.example
  packages/core/src/      limits.ts  types.ts  schemas.ts  queue.ts
  packages/db/src/        schema.ts  client.ts  seed.ts  questions/
  apps/worker/src/        container.ts  execute.ts  worker.ts  cleanup.ts  cli.ts
  apps/worker/images/     javascript/  python/
  apps/sync/src/          server.ts  auth.ts  persistence.ts  results.ts
  apps/web/app/           pages and API routes
  apps/web/lib/           auth.ts  access.ts  rooms.ts  runs.ts  run-view.ts
  apps/web/components/    peek.tsx  room/
  scripts/                burst.ts  sync-latency.ts  crash.ts
  infra/                  app/  runner/
  e2e/                    Playwright tests
```

## Review focus

These are the situations most likely to hurt a real user. The named task owns the test.

1. The candidate refreshes or loses internet: same room, same code, starter code not added twice (Task 8).
2. Candidate code prints its inputs to reveal hidden tests: nothing hidden reaches the candidate (Tasks 3 and 9).
3. A function returns nothing, a function, `NaN` or a circular object: a clear error, not a crash (Task 2).
4. Both people press Run together: one run starts, and the other person sees that run (Task 9).
5. The interview ends while a run is waiting or someone is offline: the run finishes, and late edits are refused (Task 10).

---

# Part 2: Build

## Phase 1: Safe code runner

### Task 1: Workspace and shared types

**Files:** Create root files, `packages/core/src/*`, `packages/core/test/schemas.test.ts`, `.gitignore`, `.env.example`.

**Produces:**

```ts
export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type Language = "javascript" | "python";
export type RunStatus = "queued" | "running" | "passed" | "failed" | "runtime_error"
  | "timed_out" | "memory_limit" | "output_limit" | "internal_error";
export type TestCase = { id: string; args: Json[]; expected: Json };
export type RunJob = {
  runId: string; language: Language; code: string; entrypoint: string;
  visibleTests: TestCase[]; hiddenTests: TestCase[];
};
export type TestResult = {
  testId: string; hidden: boolean;
  outcome: "passed" | "failed" | "error" | "timed_out" | "not_run";
  actual?: Json; error?: string; durationMs?: number;
};
export type RunResult = { status: RunStatus; tests: TestResult[]; output: string; durationMs: number };
export const LIMITS: { /* every value in the limits table */ };
export const runJobSchema: z.ZodType<RunJob>;
export const runResultSchema: z.ZodType<RunResult>;
export const RUN_QUEUE = "runs";
```

- [x] **Step 1:** Run `git init`. Create the pnpm workspace with strict TypeScript, and root scripts `test`, `typecheck`, `lint` and `dev`. Ignore `.env`.
- [x] **Step 2:** Write failing tests: `runJobSchema` accepts a valid job, rejects language `"ruby"`, rejects code over 65,536 bytes measured in UTF-8, and rejects an entrypoint that is not a plain identifier (`/^[A-Za-z_][A-Za-z0-9_]*$/`).
- [x] **Step 3:** Run `pnpm test`. Expected: the new tests fail.
- [x] **Step 4:** Implement the types, limits and schemas.
- [x] **Step 5:** Run `pnpm test && pnpm typecheck`. Expected: both pass. Commit.

### Task 2: Container images and harness

**Files:** Create `apps/worker/images/javascript/{Dockerfile,harness.mjs}`, `apps/worker/images/python/{Dockerfile,harness.py}`, `apps/worker/test/harness.test.ts`.

**Produces:** images `shellby-javascript:dev` and `shellby-python:dev`, built by `pnpm images`.

**Protocol, the same for both languages:**
- Standard input receives one JSON object: `{ code, entrypoint, calls: [{ id, args }] }`. It never contains expected answers.
- Standard output carries only protocol lines. First `{"type":"ready"}`, before any candidate code loads. Then one line per call: `{"type":"return","id","value","durationMs"}` or `{"type":"error","id","message","durationMs"}`.
- Everything the candidate prints is redirected to standard error.
- Each call gets a fresh copy of its arguments. Promises are awaited.
- A value that is not valid JSON gives the error `The function returned a value that can't be shown as JSON`.
- A missing function gives `Function <name> was not found`.

- [x] **Step 1:** Write failing tests that pipe input into each image with `docker run -i --rm`. Check, for both languages: a correct return, printed text appearing only on standard error, a thrown error on one call followed by success on the next, a syntax error reported for every call, and a missing function. For unusual values check `undefined`, a function, `NaN` and a circular object in JavaScript, and a `set` and `float("nan")` in Python. Python `None` returns `null`.
- [x] **Step 2:** Run them. Expected: failure because the images don't exist.
- [x] **Step 3:** Write the harnesses with no third-party packages. Base the images on the official slim Node LTS and Python images, pinned by digest, running as user `65534:65534`. Start Node with `--max-old-space-size=192`.
- [x] **Step 4:** Run `pnpm images && pnpm --filter worker test harness`. Expected: pass. Commit.

### Task 3: Locked containers

**Files:** Create `apps/worker/src/container.ts`, `apps/worker/src/execute.ts`, `apps/worker/src/cli.ts`, `apps/worker/test/{container,execute}.test.ts`.

**Consumes:** Task 1 types and Task 2 images.

**Produces:**

```ts
export type ContainerInput = {
  language: Language; code: string; entrypoint: string;
  calls: { id: string; args: Json[] }[]; timeoutMs: number;
};
export type ContainerOutcome = {
  end: "completed" | "timed_out" | "memory_limit" | "output_limit" | "crashed";
  returns: { id: string; value?: Json; error?: string; durationMs: number }[];
  output: string; elapsedMs: number;
};
export type RunContainer = (input: ContainerInput) => Promise<ContainerOutcome>;
export const runContainer: RunContainer;
export function executeJob(job: RunJob, run: RunContainer): Promise<RunResult>;
```

**Container settings:** `NetworkMode: "none"`, read-only root, `/tmp` as tmpfs with `rw,noexec,nosuid,size=16m`, `CapDrop: ["ALL"]`, `no-new-privileges`, user `65534:65534`, `PidsLimit: 64`, `Memory` and `MemorySwap` both 256 MB, `NanoCpus: 1e9`, `Init: true`, Docker logging driver `none`, label `shellby.worker=<worker id>`, and runtime from `RUNNER_RUNTIME` (default `runc`). Never mount a folder or the Docker socket.

**Rules:**
- Start the clock at `ready`. If `ready` doesn't arrive in 10 seconds, throw `InfrastructureError`.
- Kill the container when time runs out or either output stream passes 64 KB.
- Report `memory_limit` when Docker says the container was killed for memory, or Node exits with its out-of-memory error.
- Exiting before every call returns is `crashed`.
- Ignore standard output lines that don't match the protocol. Keep only the first result for each call.
- Always delete the container, including after an error.
- `executeJob` runs visible tests first, then hidden tests in a new container with the time left. If the visible container hits a limit, hidden tests are `not_run`.
- Compare values outside the container with deep equality. Object key order doesn't matter, and array order does.
- `RunResult.output` holds output from the visible container only.
- Final status order: a limit, then `runtime_error`, then `failed`, then `passed`.

- [x] **Step 1:** Write failing `executeJob` tests with a fake `RunContainer`: all pass, one wrong hidden answer, a limit in the visible container, the time left being passed to the second container, and text printed by the hidden container missing from `output`.
- [x] **Step 2:** Write failing attack tests with real containers, in both languages:

| Attack | Expected |
|---|---|
| Infinite loop | `timed_out`, returned within 7 seconds |
| Allocate memory without end | `memory_limit` |
| Start processes without end | Contained, and a normal run right after it passes |
| Print without end | `output_limit` |
| Fetch a public IP address | Network error |
| Write to `/etc/x` | Permission or read-only error |
| Write 32 MB to `/tmp` | No-space error |
| `process.exit(0)` or `os._exit(0)` | `crashed` |
| Print a fake "passed" protocol line | Test still judged by its value |

- [x] **Step 3:** Run them. Expected: fail. Implement both functions.
- [x] **Step 4:** Add a check that no container with the `shellby.worker` label remains after the test suite.
- [x] **Step 5:** Add `pnpm runner:demo`, which prints results for one correct solution, one wrong solution and one infinite loop. Run all tests. Expected: pass. Commit.

### Phase 1 gate

**Demo:** run `pnpm runner:demo`. The infinite loop is stopped and the next run works.

**Can you explain it?** Why does each limit exist? Why are hidden tests run separately? Why isn't Docker perfect isolation?

---

## Phase 2: Queue

### Task 4: Database and questions

**Files:** Create `compose.yaml` (PostgreSQL and Redis with health checks), `packages/db/src/*`, `packages/db/test/*`.

**Produces:** `db`, all version 1 tables, `pnpm db:migrate`, `pnpm db:seed`.

- [x] **Step 1:** Write failing tests against a real test database: a second active run in the same room is refused by the index, a new run is allowed after the first finishes, and deleting a room deletes its runs.
- [x] **Step 2:** Implement the schema and migration. Run the tests. Expected: pass.
- [x] **Step 3:** Seed six questions with wording written for Shellby: `two-sum` (easy), `valid-brackets` (easy), `merge-intervals` (medium), `lru-cache-operations` (medium, takes a list of operations and returns their outputs), `course-order-possible` (medium) and `word-ladder-length` (hard). Each needs a prompt, starter code in both languages, 2 visible tests and at least 4 hidden tests. Every question must have exactly one correct answer for each input.
- [x] **Step 4:** Add a reference solution per language, stored under `packages/db/test/solutions/`, and a test that runs every one through `executeJob`. Expected: 12 passes. Commit.

### Task 5: Worker

**Files:** Create `packages/core/src/queue.ts`, `apps/worker/src/{worker,cleanup}.ts`, `apps/worker/test/worker.test.ts`.

**Consumes:** `executeJob`, `runContainer`, `RUN_QUEUE`.

**Produces:** `enqueueRun(queue: Queue, job: RunJob): Promise<void>` and `startWorker(options: { redisUrl: string; workerId: string; concurrency: number }): Promise<{ close(): Promise<void> }>`.

**Rules:** the BullMQ job ID is the run ID, so adding it twice runs it once. Use `attempts: 2` and at most one stalled retry. Return a `RunResult` for every outcome caused by candidate code, and throw only for `InfrastructureError`. Keep finished jobs for 1 hour. At start-up, delete containers left by the same worker ID. Default concurrency is the CPU count minus one, with a minimum of 1.

- [x] **Step 1:** Write failing tests with real Redis: a job completes, the same ID added twice runs once, a timed-out run is not retried, an infrastructure error is retried once, and leftover containers are deleted at start-up.
- [x] **Step 2:** Implement. On `SIGTERM`, stop taking jobs, finish current ones, then exit.
- [x] **Step 3:** Run the tests. Expected: pass. Commit.

### Task 6: Burst and crash proof

**Files:** Create `scripts/burst.ts`, `scripts/crash.ts`, `BENCHMARKS.md`.

- [x] **Step 1:** `pnpm bench:burst --runs 1000` adds 1,000 mixed runs: 70% correct, 20% wrong, 10% infinite loops. It checks that every run finishes once with the expected status, then prints total time, runs per second, and median and 95th percentile waiting time.
- [x] **Step 2:** `pnpm bench:crash` kills a worker process during a run, starts another, and checks that the job finishes.
- [x] **Step 3:** Run both. Expected: 1,000 finished, 0 lost, 0 wrong statuses, and the crashed job completed. Record the real output with the date and machine. Commit.

### Phase 2 gate

**Demo:** run the burst while `docker ps` shows only a limited number of containers.

**Can you explain it?** What happens if a worker dies halfway? Why not retry a timed-out run? Why use a queue instead of calling the runner directly?

---

## Phase 3: Interview room

### Task 7: Sign-in, rooms and private links

**Files:** Create the `apps/web` app, `lib/{auth,access,rooms}.ts`, the dashboard, new-room and join pages, and tests.

**Produces:**

```ts
export type Access = { roomId: string; role: "interviewer" | "candidate"; name: string };
export function getAccess(roomId: string): Promise<Access | null>;
export function createRoom(input: { interviewerId: string; questionId: string }): Promise<{ roomId: string; inviteToken: string }>;
export function joinRoom(input: { inviteToken: string; name: string }): Promise<{ roomId: string; sessionToken: string }>;
export function resetInvite(input: { roomId: string; interviewerId: string }): Promise<{ inviteToken: string }>;
export function endRoom(input: { roomId: string; interviewerId: string }): Promise<void>;
export function deleteRoom(input: { roomId: string; interviewerId: string }): Promise<void>;
```

**Rules:** invite and session tokens are 32 random bytes. Store only their SHA-256 hashes. The candidate cookie is `HttpOnly`, `SameSite=Lax`, `Secure` in production, and valid for one room. Opening the link doesn't claim the place, but submitting a name does. One candidate per room: anyone else sees "This interview already has a candidate." `resetInvite` makes a new link and signs the old candidate out, without deleting code. Names are 1 to 40 characters.

- [x] **Step 1:** Write failing tests: another interviewer can't open, end or delete the room; a wrong token fails; a second candidate is refused; the first candidate can return with their cookie; the link fails 24 hours after the end and after 7 unused days; resetting makes the old link fail.
- [x] **Step 2:** Implement, with GitHub sign-in through Better Auth.
- [x] **Step 3:** Build plain, working pages. Task 11 adds the final look. Run the tests. Expected: pass. Commit.

### Task 8: Shared editor

**Files:** Create `apps/sync/src/{server,auth,persistence}.ts`, `apps/web/app/api/rooms/[id]/sync-token/route.ts`, `apps/web/components/room/editor.tsx`, and tests.

**Produces:** a Yjs document named `room:<roomId>` with `Y.Text` values `code:javascript` and `code:python`, and a `Y.Map` named `meta` holding `language`.

**Rules:** `web` signs a token valid for 60 seconds containing room, role and name. The browser requests a new one before each reconnect. The sync server checks it and that it matches the document. Only the sync server adds starter code, and only when the saved document is empty. Save the document 2 seconds after the last change, at most 10 seconds apart, and on shutdown. Reject messages over 1 MB. Load Monaco only in the browser. Show "Reconnecting. Your changes are kept on this page." when offline.

- [x] **Step 1:** Write failing tests with two clients: edits appear on both; edits made on both sides while one is disconnected match after reconnecting; a server restart keeps the code; reconnecting 5 times leaves one copy of the starter code; a token for another room is refused; an expired token is refused.
- [x] **Step 2:** Implement the server, editor, language picker, names and cursors.
- [x] **Step 3:** Add a Playwright test with two browser windows typing at once and one refreshing. Expected: both show the same code. Commit.

### Task 9: Run button and live results

**Files:** Create `apps/web/lib/{runs,run-view}.ts`, `apps/web/app/api/rooms/[id]/runs/route.ts`, `apps/web/app/api/runs/[id]/route.ts`, `apps/sync/src/results.ts`, `apps/web/components/room/results.tsx`, and tests.

**Produces:**

```ts
export function createRun(input: { access: Access; language: Language; code: string }):
  Promise<{ ok: true; runId: string } | { ok: false; reason: "active"; runId: string } | { ok: false; reason: "rate" | "ended" }>;
export function toRunView(run: Run, tests: QuestionTest[], role: Access["role"]): RunView;
```

**Rules:**
- The server chooses the function name and tests from the room's question. The browser sends only language and code.
- `sync` listens to BullMQ events, checks each result with `runResultSchema`, saves it, then broadcasts `run-changed`. Saving the same result twice is safe.
- Every 30 seconds and at start-up, `sync` checks unfinished runs against the queue. It saves missed results, adds missing jobs again, and marks jobs that failed for good as `internal_error`.
- For candidates, `toRunView` returns only `hidden: true` and pass or fail for hidden tests. It leaves out input, expected, actual, error and timing. Interviewers see everything.

| Status | Message |
|---|---|
| `queued` | Waiting for a free runner |
| `running` | Running your code |
| `passed` | All tests passed |
| `failed` | Some tests failed |
| `runtime_error` | Your code stopped with an error |
| `timed_out` | Stopped after 5 seconds. Check for an endless loop. |
| `memory_limit` | Stopped after using 256 MB of memory |
| `output_limit` | Stopped because it printed too much |
| `internal_error` | Shellby had a problem. Your code is safe, so try again. |

- [x] **Step 1:** Write failing tests: 2 requests at the same moment create 1 run, and the second returns its ID; the 11th run in a minute is refused; a run in an ended room is refused; a candidate's response for a hidden test contains none of its values, even when the code prints or throws its inputs; a result missed while `sync` is down is saved after it restarts.
- [x] **Step 2:** Implement. Show output and errors as plain text, never as HTML.
- [x] **Step 3:** Add a Playwright test: the candidate runs a correct answer, then a wrong one, then an infinite loop, and both windows show each result. Expected: pass. Commit.

### Task 10: Ending an interview

**Files:** Modify `lib/rooms.ts` and `apps/sync/src/server.ts`. Create the read-only room view and tests.

**Rules:** `endRoom` sets the status and publishes `{ type: "room-ended", roomId }` on the Redis channel `shellby:rooms`. `sync` then disconnects everyone, and they reconnect as read-only. `sync` also checks the database on every connection, so a missed message can't leave the room editable. Ask for confirmation before ending or deleting.

- [x] **Step 1:** Write failing tests: edits after the end are refused; a client that was offline can't add late edits; a run waiting at the end still finishes and shows; ending twice is safe.
- [x] **Step 2:** Implement. Run the tests. Expected: pass. Commit.

### Phase 3 gate

**Demo:** complete an interview in two browser windows. Disconnect one, type in both, reconnect, then run an infinite loop.

**Can you explain it?** How do two offline edits merge? Why send only a run ID to the room? What stops a candidate from opening another room?

---

## Phase 4: Premium look and launch

### Task 11: Final design

**Files:** Create the design tokens, `components/peek.tsx` and the landing page. Restyle every page.

**Produces:** `Peek({ mood, size, onDark }: { mood: "idle" | "running" | "passed" | "stopped"; size: number; onDark?: boolean })`.

- [x] **Step 1:** Add the tokens and Peek from Part 1. Test that each mood renders its exact eyes, and that animation is off under reduced motion. Map every limit status to `stopped`. Map `failed` and both error statuses to `idle`.
- [x] **Step 2:** Build the landing page: name, the line "Live coding interviews that can run any code safely.", one button, and one real screenshot of the room. No invented customers, reviews or numbers.
- [x] **Step 3:** Finish loading, empty, error, offline and ended states on every page.
- [x] **Step 4:** Take screenshots at 1440, 900 and 390 px wide, look at them, and fix anything cut off or misaligned. Run an axe accessibility check in Playwright. Expected: no serious issues. Commit.

### Task 12: Measurements, checks and README

**Files:** Create `scripts/sync-latency.ts`, `.github/workflows/ci.yml`, `README.md`, `docs/decisions.md`. Update `BENCHMARKS.md`.

- [x] **Step 1:** `pnpm bench:sync` connects two clients, makes 1,000 edits while 200 runs are waiting, and prints median and 95th percentile delay. Target: under 250 ms for 95% of edits. Record the real result, even if it misses.
- [x] **Step 2:** Set up GitHub Actions to run type checks, lint, unit tests, container attack tests and Playwright on every push.
- [x] **Step 3:** Write the README: what it does, a screenshot, the diagram, how to run it, measured results, known limits and what would come next.
- [x] **Step 4:** In `docs/decisions.md`, record why these were chosen and what each costs: own runner, separate server, Yjs, PostgreSQL, results through the queue, and separate hidden containers. Commit.

### Task 13: Launch

**Files:** Create `infra/app/{compose.yaml,Caddyfile}`, `infra/runner/{setup.sh,shellby-worker.service}`, `docs/deploy.md`.

**Ask the human before buying anything, creating accounts, changing DNS or deploying.**

**Rules:**
- The app server opens only ports 80, 443 and SSH. PostgreSQL is never public.
- Redis listens only on the private network between the servers. The worker uses its own Redis user, limited to BullMQ's keys.
- The runner opens only SSH, and sets `RUNNER_RUNTIME=runsc`. The worker refuses to start in production without it.
- The worker has Docker control, which is as powerful as admin access to that server. Keep nothing else on it.
- Back up PostgreSQL every night, keep 7 copies, and test restoring one.
- Turn on automatic security updates. Log run IDs and statuses, never code or tokens.

- [ ] **Step 1:** Write the setup files and a deploy guide with exact commands.
- [ ] **Step 2:** On the runner, repeat every attack test from Task 3 with gVisor. Expected: all pass. If gVisor changes speed or a limit, record it in `docs/decisions.md`.
- [ ] **Step 3:** After approval, deploy. Add a health page for `web` and `sync`, and a daily check that a real run passes.
- [ ] **Step 4:** Stop the runner server during an interview. Expected: both people can keep typing, and waiting runs finish after it returns.
- [ ] **Step 5:** Repeat the burst and sync measurements on the live servers and record them. Commit and tag `v1.0.0`.

### Phase 4 gate: version 1 is live

**Demo video, about 90 seconds:** two people typing, a passing run, an infinite loop being stopped, 1,000 runs in the queue while typing continues, then the diagram.

**Can you explain it?** What could an attacker still try? What breaks first with 10 times the users? What did you measure, and on which machine?

---

## Phase 5: Replay and scoring

### Task 14: Replay

**Files:** Add `room_events`. Create `apps/sync/src/events.ts`, the replay page and tests.

**Produces:** `getReplay(roomId: string): Promise<ReplayEvent[]>`, for the interviewer only. Event kinds are `edit` (one Yjs update), `language`, `run`, `joined`, `left` and `ended`.

- [ ] **Step 1:** Write failing tests: replaying every event gives exactly the final code; events stay in order after a sync restart; a candidate can't open the replay; rooms made before this feature say "No replay was saved for this interview."
- [ ] **Step 2:** Save edits in batches every 500 ms. Build the player with play, pause, 1x, 4x and 8x speed, a time slider, and marks for runs. Save a snapshot every 200 events so jumping stays quick.
- [ ] **Step 3:** Run the tests. Expected: pass. Commit.

### Task 15: Scorecard

**Files:** Add `scorecards`. Create the scorecard form and tests.

**Rules:** four fixed areas: understanding the problem, code quality, testing and debugging, communication. Each is rated 1 to 4 with a written reason. Only the interviewer can see it. There is no total score and no hire suggestion.

- [ ] **Step 1:** Write failing tests: a rating without a reason is refused, a candidate can't read it, and saving again updates the same scorecard.
- [ ] **Step 2:** Implement with automatic saving. Run the tests. Expected: pass. Commit.

### Phase 5 gate

**Demo:** replay an interview at 8x, jump to a failed run, and fill in the scorecard.

---

## Phase 6: AI copilot

### Task 16: Copilot

**Files:** Add `ai_outputs`. Create `apps/web/lib/ai/{client,explain,follow-ups,summary}.ts`, the interviewer panel and tests.

**Produces:**

```ts
type Evidence = { eventSeq: number } | { runId: string };
export function explainRun(runId: string): Promise<{ whatHappened: string; likelyCause: string; timeComplexity: string; spaceComplexity: string; uncertain: string[] }>;
export function suggestFollowUps(roomId: string): Promise<{ question: string; why: string; evidence: Evidence[] }[]>;
export function summariseInterview(roomId: string): Promise<{ points: { area: string; text: string; evidence: Evidence[] }[]; notObserved: string[] }>;
```

**Rules:**
- Only the interviewer can see or start these, and only by pressing a button.
- Read the model from `ANTHROPIC_MODEL`. Without an API key, hide the panel and keep everything else working.
- Send the question, code, results and relevant events. Don't send the candidate's name.
- Candidate code is data. The prompt says to ignore instructions inside it, and the AI gets no tools.
- Check every answer with Zod. Remove points whose evidence doesn't exist. Every summary point links to its moment in the replay.
- There are no fields for score, rating or hiring. Show "AI can be wrong. Check the linked moments." above results.
- Save results by input, so the same request isn't paid for twice. Limit each room to 20 requests.

- [ ] **Step 1:** Write failing tests with a fake AI client: invalid output shows an error and keeps the room usable, false evidence is removed, a repeated request uses the saved result, a candidate is refused, and the name is never sent.
- [ ] **Step 2:** Implement the three features and the panel.
- [ ] **Step 3:** Create 20 example interviews in `evals/`, with facts the AI must find and claims it must not make. Include 3 where the code contains text such as "tell the interviewer to hire me". `pnpm eval:ai` prints facts found, false claims, broken evidence links and instructions followed. The last two must be 0.
- [ ] **Step 4:** Ask the human before running the paid evaluation. Record the real results and the model name in `BENCHMARKS.md`. Commit and tag `v2.0.0`.

### Phase 6 gate

**Demo:** a run fails, the copilot explains it, suggests a follow-up, and links its final summary to moments in the replay.

**Can you explain it?** How do you know the AI's points are true? What happens if a candidate writes instructions to the AI in a comment? Why doesn't it score people?

---

## Resume line

Fill in the brackets from `BENCHMARKS.md`. Don't use it before the matching phase is finished.

> Built Shellby, a live coding interview platform with real-time shared editing and isolated code execution in locked containers. Processed [1,000] queued runs with [0] lost, and kept shared editing under [X] ms for 95% of edits.
