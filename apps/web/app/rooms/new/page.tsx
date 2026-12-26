import { db } from "@shellby/db/client";
import { questions } from "@shellby/db/schema";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Logo } from "../../../components/logo.tsx";
import { NewRoomForm } from "../../../components/new-room-form.tsx";
import { getUser } from "../../../lib/access.ts";

export const metadata: Metadata = { title: "New room" };

export default async function NewRoom() {
  if (!(await getUser())) redirect("/");
  const list = await db
    .select({ id: questions.id, title: questions.title, difficulty: questions.difficulty })
    .from(questions)
    .orderBy(questions.difficulty, questions.title);
  return (
    <div className="mx-auto max-w-3xl px-6 py-6">
      <header className="mb-14 flex min-h-10.5 items-center justify-between">
        <Logo />
        <Link className="link" href="/">
          Your interviews
        </Link>
      </header>
      <main>
        <h1 className="mb-6 text-3xl">New room</h1>
        <NewRoomForm questions={list} />
      </main>
    </div>
  );
}
