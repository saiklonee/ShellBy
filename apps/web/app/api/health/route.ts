import { db } from "@shellby/db/client";

export const dynamic = "force-dynamic";

export async function GET() {
  const ok = await db.execute("select 1").then(
    () => true,
    () => false,
  );
  return Response.json({ ok }, { status: ok ? 200 : 503 });
}
