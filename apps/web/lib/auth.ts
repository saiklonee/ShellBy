import * as schema from "@shellby/db/auth-schema";
import { db } from "@shellby/db/client";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";

/** The ways to sign in whose keys are set. */
export const signInOptions = [
  { id: "github", name: "GitHub", clientId: process.env.GITHUB_CLIENT_ID, clientSecret: process.env.GITHUB_CLIENT_SECRET },
  { id: "google", name: "Google", clientId: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET },
].filter(({ clientId, clientSecret }) => clientId && clientSecret);

/** Interviewer accounts. The URL and secret come from BETTER_AUTH_URL and BETTER_AUTH_SECRET. */
export const auth = betterAuth({
  database: drizzleAdapter(db, { provider: "pg", schema }),
  socialProviders: Object.fromEntries(
    signInOptions.map(({ id, clientId, clientSecret }) => [id, { clientId, clientSecret }]),
  ),
});
