import * as schema from "@shellby/db/auth-schema";
import { db } from "@shellby/db/client";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";

/** Interviewer accounts. The URL and secret come from BETTER_AUTH_URL and BETTER_AUTH_SECRET. */
export const auth = betterAuth({
  database: drizzleAdapter(db, { provider: "pg", schema }),
  socialProviders: {
    github: {
      clientId: process.env.GITHUB_CLIENT_ID ?? "",
      clientSecret: process.env.GITHUB_CLIENT_SECRET ?? "",
    },
  },
});
