import { db } from "@shellby/db/client";
import { desc, eq } from "@shellby/db/orm";
import { questions, rooms } from "@shellby/db/schema";
import Link from "next/link";
import { SignIn, SignOut } from "../components/auth-buttons.tsx";
import { Logo } from "../components/logo.tsx";
import { Peek } from "../components/peek.tsx";
import { RoomActions } from "../components/room-actions.tsx";
import { getUser } from "../lib/access.ts";
import { signInOptions } from "../lib/auth.ts";

const STATUS = { waiting: "Waiting for the candidate", live: "In progress", ended: "Ended" };

export default async function Home() {
  const user = await getUser();
  if (!user) {
    return (
      <main className="mx-auto max-w-6xl px-6 pt-16 pb-24 wide:pt-24">
        <Peek mood="idle" size={72} />
        <h1 className="mt-6 text-5xl wide:text-6xl">Shellby</h1>
        <p className="mt-4 mb-8 max-w-xl text-xl text-balance text-muted">
          Live coding interviews that can run any code safely.
        </p>
        {/* Only these two fields: the rest of each option is secret. */}
        <SignIn options={signInOptions.map(({ id, name }) => ({ id, name }))} />
        <img
          src="/room.png"
          width={1440}
          height={900}
          alt="An interview room: the question on the left, the shared code on the right, and the test results below it."
          className="mt-16 h-auto w-full rounded-card border border-line"
        />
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
    <div className="mx-auto max-w-3xl px-6 py-6">
      <header className="mb-14 flex items-center justify-between">
        <Logo />
        <SignOut />
      </header>
      <main>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl">Your interviews</h1>
        <Link className="button button-main" href="/rooms/new">
          New room
        </Link>
      </div>
      {list.length === 0 && (
        <div className="card flex flex-col items-center gap-4 py-14 text-center text-muted">
          <Peek mood="idle" size={56} />
          <p>No interviews yet. Create a room to get a link for your candidate.</p>
        </div>
      )}
      <ul className="grid gap-3">
        {list.map((room) => (
          <li key={room.id} className="card">
            <h2 className="text-lg">
              <Link className="underline-offset-4 hover:underline" href={`/rooms/${room.id}`}>
                {room.title}
              </Link>
            </h2>
            <p className="mt-1 text-muted">
              {[STATUS[room.status], room.candidateName, room.createdAt.toLocaleDateString("en", { dateStyle: "medium" })]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <RoomActions
              roomId={room.id}
              title={room.title}
              canReset={room.status !== "ended"}
              canReplay={room.status === "ended"}
              canScore={room.status !== "waiting"}
            />
          </li>
        ))}
      </ul>
      </main>
    </div>
  );
}
