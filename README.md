# Shellby

Live coding interviews that can run any code safely.

Two people share one editor, press Run, and see the same results. The code they run stays locked inside its own container, with no internet, strict limits and no path to anyone's data.

![The interview room: question on the left, shared code on the right, test results below](docs/images/room.png)

## What it does

- The interviewer signs in with GitHub or Google, picks a question and gets one private link.
- The candidate opens the link and enters a name. No account is needed.
- Both type in the same editor and see each other's cursors. Edits made while offline are merged afterwards.
- Either person runs the tests, in JavaScript or Python. Endless loops, memory bombs, fork bombs and network calls are stopped.
- Hidden tests show the candidate only pass or fail.
- When the interviewer ends the room, the code becomes read-only.
- Afterwards, the interviewer can replay the interview at up to 8x, jump to any run, and fill in a scorecard.
- An optional AI copilot explains runs, suggests follow-up questions and summarises the interview. Every summary point links to a real moment in the replay. It never scores anyone or says whether to hire.

## How it works

```mermaid
flowchart TB
  A[Interviewer's browser] & B[Candidate's browser] <--> W & S
  subgraph app [App server]
    W[web: Next.js] --> P[(PostgreSQL)]
    S[sync: Hocuspocus and Yjs] --> P
    W --> R[(Redis queue)]
    R --> S
  end
  subgraph runner [Runner server]
    K[worker] <--> C[Locked containers, new for every run]
  end
  R <--> K
```

1. `web` saves the run and adds it to the queue.
2. `worker` starts a new container for the visible tests and another for the hidden ones, compares the answers outside them, and returns the result through the queue.
3. `sync` saves the result and tells the room only which run changed.
4. Each browser asks `web` for the run, and `web` removes what that person may not see.

The reasons behind these choices, and what they cost, are in [docs/decisions.md](docs/decisions.md).

## Measured results

From [BENCHMARKS.md](BENCHMARKS.md), on one laptop with an AMD Ryzen 5 7235HS and Docker Desktop, 26 December 2026:

| Test | Result |
|---|---|
| 1,000 runs added at once | 1,000 finished, 0 lost, 0 repeated, 1.56 runs per second |
| Worker killed during a run | The run finished on another worker after 15.5 seconds |
| 1,000 edits while 200 runs waited | 95% reached the other person within 2.6 ms, without internet delay |

## Run it on your computer

You need Node.js 24 or newer, pnpm 12 and Docker.

```sh
pnpm install
cp .env.example .env      # then fill in the empty values, as the file explains
docker compose up -d --wait
pnpm images               # builds the two containers that run code
pnpm db:migrate
pnpm db:seed
pnpm dev                  # http://localhost:3000
```

To sign in, set up one of these, or both, and put its ID and secret in `.env`:

- a [GitHub OAuth app](https://github.com/settings/developers) with the callback URL `http://localhost:3000/api/auth/callback/github`
- a [Google web client](https://console.cloud.google.com/apis/credentials) with the redirect address `http://localhost:3000/api/auth/callback/google`

Someone who uses both with the same verified email gets one account.

| Command | What it does |
|---|---|
| `pnpm test` | Unit, database, sync and container attack tests |
| `pnpm test:e2e` | Whole interviews in two browser windows |
| `pnpm runner:demo` | Runs good and hostile code, and prints what happened |
| `pnpm eval:ai --check` | Runs the code of the 20 example interviews that test the AI, without asking the AI |
| `pnpm eval:ai` | Asks the AI about them too. This needs an API key and costs money |
| `pnpm bench:burst`, `bench:crash`, `bench:sync` | The measurements above |

To put it online, follow [docs/deploy.md](docs/deploy.md).

## Known limits

- Containers share the server's kernel. On a real server, gVisor adds a second barrier, but no isolation is perfect.
- Each room is for one interviewer and one candidate.
- There is one app server. If it stops, interviews stop until it returns.
- A candidate can learn a little about hidden tests from which ones pass.
- The AI copilot hasn't been measured with a real model yet, only tested with a fake one. Its evaluation finds facts by matching words, so read the answers too.
- The six questions are fixed. There is no page for adding your own.

## What would come next

- Measuring on real servers instead of a laptop, and measuring the AI copilot.
- Questions written by the interviewer.
- More than one app server, which needs shared state between sync servers.

## Built with

TypeScript, Next.js, React, Tailwind CSS, Monaco, Yjs, Hocuspocus, PostgreSQL, Drizzle, Redis, BullMQ, Docker, Better Auth, the Claude API, Zod, Vitest and Playwright.
