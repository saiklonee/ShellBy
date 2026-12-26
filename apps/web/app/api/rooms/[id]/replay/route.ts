import { getAccess } from "../../../../../lib/access.ts";
import { getReplay } from "../../../../../lib/replay.ts";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const access = await getAccess((await params).id);
  if (access?.role !== "interviewer") return Response.json({ error: "Not allowed" }, { status: 403 });
  return Response.json(await getReplay(access.roomId), { headers: { "Cache-Control": "no-store" } });
}
