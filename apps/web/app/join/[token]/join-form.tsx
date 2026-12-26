"use client";

import { useActionState } from "react";
import { joinAction } from "../../actions.ts";

export function JoinForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(joinAction, {});
  return (
    <form action={action} className="card">
      <input type="hidden" name="token" value={token} />
      <label className="block font-medium">
        Your name
        <input className="field mt-1" name="name" required maxLength={40} autoComplete="name" autoFocus />
      </label>
      {state.error && (
        <p role="alert" className="mt-3 text-fail">
          {state.error}
        </p>
      )}
      <p className="mt-4 text-sm text-muted">
        Your code and run results are saved for the interviewer, who may use AI to summarise them.
      </p>
      <button className="button button-main mt-5" disabled={pending}>
        Join interview
      </button>
    </form>
  );
}
