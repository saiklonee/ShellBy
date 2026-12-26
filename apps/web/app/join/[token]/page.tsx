import { redirect } from "next/navigation";
import { getAccess } from "../../../lib/access.ts";
import { findInvite } from "../../../lib/rooms.ts";
import { JoinForm } from "./join-form.tsx";

export default async function Join({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const room = await findInvite(token);
  if (room && (await getAccess(room.id))) redirect(`/rooms/${room.id}`);

  let problem: string | undefined;
  if (!room) problem = "This link doesn't work. Ask your interviewer for a new one.";
  else if (room.status === "ended") problem = "This interview has ended.";
  else if (room.candidateSessionHash) problem = "This interview already has a candidate.";

  return (
    <main className="mx-auto max-w-md px-6 py-24">
      <h1 className="mb-6 text-2xl font-semibold">Join your interview</h1>
      {problem ? <p className="card">{problem}</p> : <JoinForm token={token} />}
    </main>
  );
}
