import { db } from "@shellby/db/client";
import { eq } from "@shellby/db/orm";
import { questions, rooms } from "@shellby/db/schema";
import type { Metadata } from "next";
import Link from "next/link";
import { Notice } from "../../../components/notice.tsx";
import { RoomLoader } from "../../../components/room/room-loader.tsx";
import { getAccess } from "../../../lib/access.ts";
import { aiEnabled } from "../../../lib/ai/client.ts";

export const metadata: Metadata = { title: "Interview room" };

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
      <Notice title="You can't open this room">
        <p className="mb-6 text-muted">
          It may have been deleted, or your access has ended. If you&apos;re a candidate, ask your interviewer for a new
          link. If you&apos;re the interviewer, sign in first.
        </p>
        <Link className="button" href="/">
          Go to the start page
        </Link>
      </Notice>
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
      copilot={access.role === "interviewer" && aiEnabled()}
    />
  );
}
