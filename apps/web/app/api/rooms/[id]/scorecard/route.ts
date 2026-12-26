import { z } from "zod";
import { getAccess } from "../../../../../lib/access.ts";
import { RoomError } from "../../../../../lib/rooms.ts";
import { saveScorecard } from "../../../../../lib/scorecard.ts";

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await saveScorecard(await getAccess((await params).id), await request.json().catch(() => null));
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof RoomError) return Response.json({ error: error.message }, { status: 403 });
    if (error instanceof z.ZodError) return Response.json({ error: error.issues[0]?.message }, { status: 400 });
    throw error;
  }
}
