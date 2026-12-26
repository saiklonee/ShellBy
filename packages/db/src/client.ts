import { drizzle } from "drizzle-orm/node-postgres";
import * as authSchema from "./auth-schema.ts";
import * as schema from "./schema.ts";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env.");

export const db = drizzle(url, { schema: { ...schema, ...authSchema } });
// Without a listener, losing an unused connection (a database restart) would stop the whole program.
db.$client.on("error", (error) => console.error(`Database connection lost: ${error.message}`));
