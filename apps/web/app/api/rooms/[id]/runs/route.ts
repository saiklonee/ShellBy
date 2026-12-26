import { codeSchema } from "@shellby/core/schemas";
import { db } from "@shellby/db/client";
import { desc, eq } from "@shellby/db/orm";
import { questions, rooms, runs } from "@shellby/db/schema";
import { z } from "zod";
import { getAccess } from "../../../../../lib/access.ts";
import { toRunView } from "../../../../../lib/run-view.ts";
import { createRun } from "../../../../../lib/runs.ts";

type Context = { params: Promise<{ id: string }> };
const bodySchema = z.object({ language: z.enum(["javascript", "python"]), code: codeSchema });
const MESSAGES = {
  active: "Your code is already running.",
  rate: "You can run code 10 times a minute. Wait a moment, then try again.",
  ended: "This interview has ended.",
};

/** The room's latest run, or null. */
export async function GET(_: Request, { params }: Context) {
  const access = await getAccess((await params).id);
  if (!access) return Response.json({ error: "Not allowed" }, { status: 403 });
  const [found] = await db
    .select({ run: runs, tests: questions.tests })
    .from(runs)
    .innerJoin(rooms, eq(rooms.id, runs.roomId))
    .innerJoin(questions, eq(questions.id, rooms.questionId))
    .where(eq(runs.roomId, access.roomId))
    .orderBy(desc(runs.createdAt))
    .limit(1);
  return Response.json(found ? toRunView(found.run, found.tests, access.role) : null);
}

export async function POST(request: Request, { params }: Context) {
  const access = await getAccess((await params).id);
  if (!access) return Response.json({ error: "Not allowed" }, { status: 403 });
  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return Response.json({ error: body.error.issues[0]?.message }, { status: 400 });
  const result = await createRun({ access, ...body.data });
  if (result.ok) return Response.json(result, { status: 201 });
  return Response.json({ ...result, error: MESSAGES[result.reason] }, { status: result.reason === "rate" ? 429 : 409 });
}
