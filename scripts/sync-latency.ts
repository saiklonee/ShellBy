// Measures how long an edit takes to reach the other person while 200 runs wait in the queue.
import { type ChildProcess, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
import { HocuspocusProvider } from "@hocuspocus/provider";
import { signSyncPass } from "@shellby/core/sync-pass";
import { deleteLeftovers } from "worker/src/cleanup.ts";
import * as Y from "yjs";
import { close, kill, printMachine, queue, redisUrl, startWorkerProcess } from "./bench.ts";

const EDITS = 1_000;
const RUNS = 200;
const EVERY_MS = 40; // 25 edits a second, faster than two people type
const PORT = "4200";
const SECRET = "only-for-measuring";

// Its own database. Set before the imports below, which read it as they load.
process.env.DATABASE_URL = "postgres://shellby:shellby@localhost:5432/shellby_bench_test";
process.env.REDIS_URL = redisUrl;
const { prepareTestDb } = await import("../packages/db/test/prepare.ts");
const { db } = await import("@shellby/db/client");
const { user } = await import("@shellby/db/auth-schema");
const { questions } = await import("@shellby/db/schema");
const { seed } = await import("@shellby/db/seed");
const { createRoom } = await import("web/lib/rooms.ts");
const { createRun, runQueue } = await import("web/lib/runs.ts");

await printMachine();
await prepareTestDb();
await seed();
await queue.obliterate({ force: true });
await db.insert(user).values({ id: "bench", name: "Bench", email: "bench@example.com" });
const [question] = await db.select().from(questions).limit(1);
const newRoom = async () => (await createRoom({ interviewerId: "bench", questionId: question!.id })).roomId;

const sync = await startSyncProcess();
const worker = await startWorkerProcess("bench-sync", 7);

// Real runs from 200 rooms, so the sync server also saves their results during the measurement.
await Promise.all(
  Array.from({ length: RUNS }, async () => {
    const access = { roomId: await newRoom(), role: "interviewer" as const, name: "Bench" };
    await createRun({ access, language: "javascript", code: question!.starterCode.javascript });
  }),
);
const waitingBefore = await queue.getWaitingCount();

const roomId = await newRoom();
const writer = await join(roomId);
const reader = await join(roomId);
const sent: number[] = [];
const delays: number[] = [];
reader.text.observe((event) => {
  const now = performance.now();
  for (const { insert } of event.delta) {
    if (typeof insert !== "string") continue;
    for (const id of insert.split("\n").filter(Boolean)) delays.push(now - sent[Number(id)]!);
  }
});
for (let id = 0; id < EDITS; id++) {
  sent.push(performance.now());
  writer.text.insert(writer.text.length, `${id}\n`);
  await sleep(EVERY_MS);
}
await sleep(1_000);
const waitingAfter = await queue.getWaitingCount();

delays.sort((a, b) => a - b);
const at = (share: number) => delays[Math.ceil(delays.length * share) - 1]!.toFixed(1);
console.log(`Edits sent: ${EDITS}, received: ${delays.length}`);
console.log(`Runs waiting: ${waitingBefore} at the start, ${waitingAfter} at the end`);
console.log(`Delay: median ${at(0.5)} ms, 95th percentile ${at(0.95)} ms, longest ${at(1)} ms`);

writer.provider.destroy();
reader.provider.destroy();
await kill(worker);
await kill(sync);
await deleteLeftovers("bench-sync");
await queue.obliterate({ force: true });
await runQueue().close();
await close();
await db.$client.end();
process.exit(delays.length === EDITS ? 0 : 1);

async function startSyncProcess(): Promise<ChildProcess> {
  const child = spawn(process.execPath, [fileURLToPath(new URL("../apps/sync/src/server.ts", import.meta.url))], {
    env: { ...process.env, SYNC_PORT: PORT, SYNC_SECRET: SECRET },
    stdio: ["ignore", "pipe", "inherit"],
  });
  for await (const chunk of child.stdout!.iterator({ destroyOnReturn: false })) {
    if (String(chunk).includes("Sync ready")) break;
  }
  child.stdout!.resume();
  return child;
}

async function join(id: string) {
  const document = new Y.Doc();
  const provider = await new Promise<HocuspocusProvider>((resolve) => {
    const created: HocuspocusProvider = new HocuspocusProvider({
      url: `ws://localhost:${PORT}`,
      name: `room:${id}`,
      document,
      token: signSyncPass({ roomId: id, role: "interviewer", name: "Bench" }, SECRET),
      onSynced: () => resolve(created),
    });
  });
  return { provider, text: document.getText("measure") };
}
