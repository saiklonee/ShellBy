import { db } from "@shellby/db/client";
import { questions } from "@shellby/db/schema";
import Link from "next/link";
import { redirect } from "next/navigation";
import { NewRoomForm } from "../../../components/new-room-form.tsx";
import { getUser } from "../../../lib/access.ts";

export default async function NewRoom() {
  if (!(await getUser())) redirect("/");
  const list = await db
    .select({ id: questions.id, title: questions.title, difficulty: questions.difficulty })
    .from(questions)
    .orderBy(questions.difficulty, questions.title);
  return (
    <main className="mx-auto max-w-2xl px-6 py-12">
      <Link className="text-muted underline underline-offset-4" href="/">
        Your interviews
      </Link>
      <h1 className="mt-4 mb-6 text-2xl font-semibold">New room</h1>
      <NewRoomForm questions={list} />
    </main>
  );
}
