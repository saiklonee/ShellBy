import { db } from "@shellby/db/client";
import { desc, eq } from "@shellby/db/orm";
import { questions, rooms } from "@shellby/db/schema";
import Link from "next/link";
import { SignIn, SignOut } from "../components/auth-buttons.tsx";
import { RoomActions } from "../components/room-actions.tsx";
import { getUser } from "../lib/access.ts";

const STATUS = { waiting: "Waiting for the candidate", live: "In progress", ended: "Ended" };

export default async function Home() {
  const user = await getUser();
  if (!user) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-24">
        <h1 className="text-4xl font-semibold">Shellby</h1>
        <p className="mt-4 mb-8 text-lg text-muted">Live coding interviews that can run any code safely.</p>
        <SignIn />
      </main>
    );
  }
  const list = await db
    .select({
      id: rooms.id,
      title: questions.title,
      status: rooms.status,
      candidateName: rooms.candidateName,
      createdAt: rooms.createdAt,
    })
    .from(rooms)
    .innerJoin(questions, eq(questions.id, rooms.questionId))
    .where(eq(rooms.interviewerId, user.id))
    .orderBy(desc(rooms.createdAt));

  return (
    <main className="mx-auto max-w-2xl px-6 py-12">
      <header className="mb-8 flex flex-wrap items-center gap-3">
        <h1 className="grow text-2xl font-semibold">Your interviews</h1>
        <Link className="button button-main" href="/rooms/new">
          New room
        </Link>
        <SignOut />
      </header>
      {list.length === 0 && <p className="text-muted">No interviews yet. Create a room to get a link for your candidate.</p>}
      <ul className="grid gap-3">
        {list.map((room) => (
          <li key={room.id} className="card">
            <h2 className="text-lg font-semibold">
              <Link className="underline-offset-4 hover:underline" href={`/rooms/${room.id}`}>
                {room.title}
              </Link>
            </h2>
            <p className="mt-1 text-muted">
              {[STATUS[room.status], room.candidateName, room.createdAt.toLocaleDateString("en", { dateStyle: "medium" })]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <RoomActions roomId={room.id} title={room.title} canReset={room.status !== "ended"} />
          </li>
        ))}
      </ul>
    </main>
  );
}
