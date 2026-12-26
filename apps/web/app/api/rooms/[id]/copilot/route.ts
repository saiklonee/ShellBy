import { z } from "zod";
import { getAccess } from "../../../../../lib/access.ts";
import { AiError, aiEnabled } from "../../../../../lib/ai/client.ts";
import { askCopilot } from "../../../../../lib/ai/copilot.ts";
import { RoomError } from "../../../../../lib/rooms.ts";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await getAccess((await params).id);
    if (!aiEnabled()) throw new AiError("The copilot is turned off.");
    return Response.json(await askCopilot(access, await request.json().catch(() => null)));
  } catch (error) {
    if (error instanceof RoomError) return Response.json({ error: error.message }, { status: 403 });
    if (error instanceof AiError) return Response.json({ error: error.message }, { status: 409 });
    if (error instanceof z.ZodError) return Response.json({ error: error.issues[0]?.message }, { status: 400 });
    throw error;
  }
}
