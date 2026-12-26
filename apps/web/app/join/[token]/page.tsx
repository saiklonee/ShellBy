import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Logo } from "../../../components/logo.tsx";
import { Notice } from "../../../components/notice.tsx";
import { getAccess } from "../../../lib/access.ts";
import { findInvite } from "../../../lib/rooms.ts";
import { JoinForm } from "./join-form.tsx";

export const metadata: Metadata = { title: "Join your interview", robots: "noindex" };

export default async function Join({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const room = await findInvite(token);
  if (room && (await getAccess(room.id))) redirect(`/rooms/${room.id}`);

  let problem: string | undefined;
  if (!room) problem = "This link doesn't work. Ask your interviewer for a new one.";
  else if (room.status === "ended") problem = "This interview has ended.";
  else if (room.candidateSessionHash) problem = "This interview already has a candidate.";

  if (problem) {
    return (
      <Notice title="You can't join with this link">
        <p className="text-muted">{problem}</p>
      </Notice>
    );
  }
  return (
    <div className="flex min-h-dvh flex-col px-6 py-6">
      <Logo />
      <main className="m-auto w-full max-w-md py-12">
        <h1 className="mb-6 text-3xl">Join your interview</h1>
        <JoinForm token={token} />
      </main>
    </div>
  );
}
