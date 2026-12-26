import { signSyncPass } from "@shellby/core/sync-pass";
import { db } from "@shellby/db/client";
import { eq } from "@shellby/db/orm";
import { rooms } from "@shellby/db/schema";
import { getAccess } from "../../../../../lib/access.ts";

/** A pass that opens this room's shared editor for the next 60 seconds. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const access = await getAccess((await params).id);
  if (!access) return Response.json({ error: "Not allowed" }, { status: 403 });
  const [room] = await db
    .select({ status: rooms.status, session: rooms.candidateSessionHash })
    .from(rooms)
    .where(eq(rooms.id, access.roomId));
  const session = access.role === "candidate" ? room?.session?.slice(0, 16) : undefined;
  const token = signSyncPass({ ...access, session }, process.env.SYNC_SECRET ?? "");
  return Response.json({ token, ended: room?.status === "ended" }, { headers: { "Cache-Control": "no-store" } });
}
