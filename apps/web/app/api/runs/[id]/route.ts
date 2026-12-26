import { db } from "@shellby/db/client";
import { eq } from "@shellby/db/orm";
import { questions, rooms, runs } from "@shellby/db/schema";
import { z } from "zod";
import { getAccess } from "../../../../lib/access.ts";
import { toRunView } from "../../../../lib/run-view.ts";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = z.uuid().safeParse((await params).id);
  const [found] = id.success
    ? await db
        .select({ run: runs, tests: questions.tests })
        .from(runs)
        .innerJoin(rooms, eq(rooms.id, runs.roomId))
        .innerJoin(questions, eq(questions.id, rooms.questionId))
        .where(eq(runs.id, id.data))
    : [];
  const access = found && (await getAccess(found.run.roomId));
  if (!access) return Response.json({ error: "Not allowed" }, { status: 403 });
  return Response.json(toRunView(found.run, found.tests, access.role));
}
