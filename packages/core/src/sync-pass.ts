import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

const LIFETIME_MS = 60_000;

const passSchema = z.object({
  roomId: z.string(),
  role: z.enum(["interviewer", "candidate"]),
  name: z.string(),
  /** Ties a candidate's pass to their sign-in, so a reset link also ends passes made before it. */
  session: z.string().optional(),
});
export type SyncPass = z.infer<typeof passSchema>;

/** `web` signs a short pass for the browser, and `sync` checks it without sharing cookies. */
export function signSyncPass(pass: SyncPass, secret: string): string {
  const body = Buffer.from(JSON.stringify({ ...pass, expiresAt: Date.now() + LIFETIME_MS })).toString("base64url");
  return `${body}.${sign(body, secret).toString("base64url")}`;
}

export function verifySyncPass(token: string, secret: string): SyncPass | null {
  const [body = "", signature = ""] = token.split(".");
  const expected = sign(body, secret);
  const given = Buffer.from(signature, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  const { expiresAt, ...pass } = JSON.parse(Buffer.from(body, "base64url").toString());
  return expiresAt > Date.now() ? passSchema.parse(pass) : null;
}

function sign(body: string, secret: string) {
  if (!secret) throw new Error("SYNC_SECRET is not set");
  return createHmac("sha256", secret).update(body).digest();
}
