import { db } from "@shellby/db/client";
import { eq } from "@shellby/db/orm";
import { questions, rooms } from "@shellby/db/schema";
import Link from "next/link";
import { RoomLoader } from "../../../components/room/room-loader.tsx";
import { getAccess } from "../../../lib/access.ts";

export default async function RoomPage({ params }: { params: Promise<{ id: string }> }) {
  const access = await getAccess((await params).id);
  const [found] = access
    ? await db
        .select({ status: rooms.status, startedAt: rooms.startedAt, endedAt: rooms.endedAt, title: questions.title, prompt: questions.prompt })
        .from(rooms)
        .innerJoin(questions, eq(questions.id, rooms.questionId))
        .where(eq(rooms.id, access.roomId))
    : [];
  if (!access || !found) {
    return (
      <main className="mx-auto max-w-md px-6 py-24">
        <h1 className="mb-4 text-2xl font-semibold">You can&apos;t open this room</h1>
        <p className="mb-6 text-muted">
          It may have been deleted, or your access has ended. If you&apos;re a candidate, ask your interviewer for a new
          link. If you&apos;re the interviewer, sign in first.
        </p>
        <Link className="button" href="/">
          Go to the start page
        </Link>
      </main>
    );
  }
  return (
    <RoomLoader
      roomId={access.roomId}
      role={access.role}
      name={access.name}
      title={found.title}
      prompt={found.prompt}
      ended={found.status === "ended"}
      startedAt={found.startedAt?.getTime() ?? null}
      endedAt={found.endedAt?.getTime() ?? null}
      syncUrl={process.env.SYNC_URL ?? "ws://localhost:4000"}
    />
  );
}
