# Decisions

Why Shellby is built this way, and what each choice costs.

## Our own code runner

**Why:** running a stranger's code safely is the hard part of this product, and a bought service would hide it. Running code in the candidate's browser would be simpler, but then hidden tests couldn't stay hidden.

**Cost:** the most work, a server that is always on, and responsibility for every security fix.

## The runner is a separate server

**Why:** the worker controls Docker, which is as powerful as being the administrator of that machine. If someone broke out of a container, they would find no database, sign-in secrets or AI key there. If the runner stops, people can still type together.

**Cost:** a second server to pay for and update. The runner still sees the code and expected answers of the runs it is given.

## Yjs for shared editing

**Why:** each edit has its own identity and is placed relative to its neighbours, not at a line number. Edits made on both sides during a disconnect can therefore be merged in any order and give the same text. Locking the editor, or keeping the last version saved, would lose work.

**Cost:** the saved document is bytes, not text you can search in the database. It also keeps some history, so it grows. Only the sync server may add the starter code, or two copies would be merged into one document.

## PostgreSQL for saved data

**Why:** rooms, runs and questions belong together, and the database can enforce the rules itself. One example is a partial unique index that refuses a second active run in a room, even if two requests arrive together.

**Cost:** it needs backups and planned migrations. A single server is also a single point of failure.

## Results come back through the queue

**Why:** the runner never needs a database connection. The sync server reads each result from Redis, checks its shape and saves it. Every 30 seconds it compares unfinished runs with the queue, so a missed event only causes a delay.

**Cost:** one more step for every result, and Redis has to be protected as carefully as the database.

## gVisor on the live runner

**Why:** ordinary containers share the server's kernel, so one kernel bug could be enough to escape. gVisor puts its own kernel, running as a normal program, between the code and the server. The worker refuses to start in production without it.

**What changed in a rehearsal** (gVisor `20261226.0` inside Docker Desktop, 26 December 2026, not yet on a real server):

- Every attack was contained.
- When code starts too many processes, gVisor ends the run or runs into the memory limit. Plain Docker refuses the extra process and lets the code continue. The candidate sees "Your code stopped with an error".
- Containers start more slowly. With many starting together on a laptop, two attack tests missed their time limits. The same attacks were stopped correctly one at a time. Measure this on the real runner before choosing how many runs it does at once.

**Cost:** slower starts and system calls, and one more program to keep updated.

## Visible and hidden tests use separate containers

**Why:** candidate code can print everything it receives. Hidden inputs go into a different container whose output is never shown to the candidate. Expected answers don't enter either container, because the worker compares the results outside.

**Cost:** two containers for each normal run, so about twice the start-up work.

**What it doesn't stop:** a candidate still learns whether each hidden test passed. With 10 runs a minute, someone patient could use that to guess facts about the hidden inputs.

## The room is told which run changed, not the result

**Why:** both people receive the same broadcast, but they may see different things. Each browser asks the website for the run, and the website removes hidden details for the candidate.

**Cost:** one extra request for each change.

## Monaco without its React wrapper

**Why:** the plan listed `@monaco-editor/react`. By default it loads the editor from another company's server, and the shared-editing library needs direct access to the editor anyway. Using `monaco-editor` directly removed one package and one outside dependency.

**Cost:** about 30 more lines to create and clean up the editor.

## Replay stores edits, not video or full copies

**Why:** Yjs already describes every change as a small update. Saving those in order, merged every half second, rebuilds the code at any moment exactly. The player keeps a snapshot every 200 edits, so jumping back doesn't start from the beginning. The same saved edits also repair a room if `sync` crashes before its slower full save.

**Cost:** one more table that grows with each interview, and rooms made before this have no replay.

## The AI must show evidence, and never scores

**Why:** a confident summary can be wrong. Each point must name a moment in the interview. The server removes evidence that doesn't exist, and then any point left without evidence. The answer has no field for a score or for hiring, because that is a person's decision.

**Instructions hidden in the code:** candidate code is sent as JSON data, the prompt says to ignore instructions in it, and the AI has no tools. The worst it could do is write a bad sentence, which only the interviewer sees.

**Cost:** real evidence shows that a moment exists, not that the sentence about it is right. The interviewer still has to look.

**Privacy:** the candidate's name is never added to a request. If candidates type their own name in the code, it is sent as part of the code.
