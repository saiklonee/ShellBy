import { db } from "@shellby/db/client";
import { eq } from "@shellby/db/orm";
import { questions, rooms } from "@shellby/db/schema";
import type { Metadata } from "next";
import Link from "next/link";
import { Notice } from "../../../../components/notice.tsx";
import { ReplayLoader } from "../../../../components/replay/replay-loader.tsx";
import { getAccess } from "../../../../lib/access.ts";
import { aiEnabled } from "../../../../lib/ai/client.ts";

export const metadata: Metadata = { title: "Replay" };

export default async function ReplayPage({ params }: { params: Promise<{ id: string }> }) {
  const access = await getAccess((await params).id);
  const [found] =
    access?.role === "interviewer"
      ? await db
          .select({ title: questions.title, candidateName: rooms.candidateName })
          .from(rooms)
          .innerJoin(questions, eq(questions.id, rooms.questionId))
          .where(eq(rooms.id, access.roomId))
      : [];
  if (!access || !found) {
    return (
      <Notice title="You can't open this replay">
        <p className="mb-6 text-muted">Only the interviewer can see it. If that&apos;s you, sign in first.</p>
        <Link className="button" href="/">
          Go to the start page
        </Link>
      </Notice>
    );
  }
  return (
    <ReplayLoader
      roomId={access.roomId}
      title={found.title}
      candidateName={found.candidateName ?? "Candidate"}
      copilot={aiEnabled()}
    />
  );
}
