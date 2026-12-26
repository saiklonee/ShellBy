import { Redis } from "ioredis";
import { env } from "./env.ts";

// Set before the imports below, which read it as they load.
Object.assign(process.env, env);
const { prepareTestDb } = await import("../packages/db/test/prepare.ts");
const { seed } = await import("@shellby/db/seed");
const { db } = await import("@shellby/db/client");

await prepareTestDb();
await seed();
await db.$client.end();

const redis = new Redis(env.REDIS_URL);
await redis.flushdb();
await redis.quit();
