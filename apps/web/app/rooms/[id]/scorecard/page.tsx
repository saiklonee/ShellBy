import { db } from "@shellby/db/client";
import { eq } from "@shellby/db/orm";
import { questions, rooms } from "@shellby/db/schema";
import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "../../../../components/logo.tsx";
import { Notice } from "../../../../components/notice.tsx";
import { ScorecardForm } from "../../../../components/scorecard-form.tsx";
import { getAccess } from "../../../../lib/access.ts";
import { getScorecard } from "../../../../lib/scorecard.ts";

export const metadata: Metadata = { title: "Scorecard" };

export default async function ScorecardPage({ params }: { params: Promise<{ id: string }> }) {
  const access = await getAccess((await params).id);
  const [found] =
    access?.role === "interviewer"
      ? await db
          .select({ title: questions.title, candidateName: rooms.candidateName, status: rooms.status })
          .from(rooms)
          .innerJoin(questions, eq(questions.id, rooms.questionId))
          .where(eq(rooms.id, access.roomId))
      : [];
  if (!access || !found) {
    return (
      <Notice title="You can't open this scorecard">
        <p className="mb-6 text-muted">Only the interviewer can see it. If that&apos;s you, sign in first.</p>
        <Link className="button" href="/">
          Go to the start page
        </Link>
      </Notice>
    );
  }
  return (
    <div className="mx-auto max-w-3xl px-6 py-6">
      <header className="mb-14 flex items-center gap-6">
        <Logo />
        {found.status === "ended" && (
          <Link className="link ml-auto" href={`/rooms/${access.roomId}/replay`}>
            Replay
          </Link>
        )}
        <Link className={`link ${found.status === "ended" ? "" : "ml-auto"}`} href={`/rooms/${access.roomId}`}>
          Open room
        </Link>
      </header>
      <main>
        <h1 className="text-3xl">Scorecard</h1>
        <p className="mt-1 mb-8 text-muted">
          {found.title} with {found.candidateName ?? "the candidate"}. Only you can see this.
        </p>
        <ScorecardForm roomId={access.roomId} saved={await getScorecard(access)} />
      </main>
    </div>
  );
}
