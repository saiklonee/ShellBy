"use client";

import Link from "next/link";
import { useActionState } from "react";
import { createRoomAction } from "../app/actions.ts";
import { InviteLink } from "./invite-link.tsx";

export function NewRoomForm({ questions }: { questions: { id: string; title: string; difficulty: string }[] }) {
  const [state, action, pending] = useActionState(createRoomAction, {});
  if (state.inviteToken) {
    return (
      <div className="card">
        <h2 className="text-lg">Your room is ready</h2>
        <InviteLink token={state.inviteToken} />
        <Link className="button button-main mt-5" href={`/rooms/${state.roomId}`}>
          Open room
        </Link>
      </div>
    );
  }
  return (
    <form action={action}>
      <fieldset className="grid gap-2">
        <legend className="mb-3 font-medium">Choose a question</legend>
        {questions.map((question) => (
          <label key={question.id} className="card flex cursor-pointer items-center gap-3 py-4 transition-colors hover:border-muted has-checked:border-accent">
            <input type="radio" name="questionId" value={question.id} required className="accent-accent" />
            <span className="grow">{question.title}</span>
            <span className="text-sm text-muted capitalize">{question.difficulty}</span>
          </label>
        ))}
      </fieldset>
      {state.error && (
        <p role="alert" className="mt-3 text-fail">
          {state.error}
        </p>
      )}
      <button className="button button-main mt-5" disabled={pending}>
        Create room
      </button>
    </form>
  );
}
