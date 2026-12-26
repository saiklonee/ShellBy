"use client";

import { useActionState } from "react";
import { deleteRoomAction, resetInviteAction } from "../app/actions.ts";
import { InviteLink } from "./invite-link.tsx";

export function RoomActions({ roomId, title, canReset }: { roomId: string; title: string; canReset: boolean }) {
  const [state, reset, pending] = useActionState(resetInviteAction, {});
  const ask = (question: string) => (event: React.FormEvent) => {
    if (!window.confirm(question)) event.preventDefault();
  };
  return (
    <>
      <div className="mt-4 flex flex-wrap gap-2">
        {canReset && (
          <form action={reset} onSubmit={ask("Make a new link? The old link stops working and the current candidate is signed out. The code is kept.")}>
            <input type="hidden" name="roomId" value={roomId} />
            <button className="button" disabled={pending}>
              New link
            </button>
          </form>
        )}
        <form action={deleteRoomAction} onSubmit={ask(`Delete the "${title}" room with its code and results? This can't be undone.`)}>
          <input type="hidden" name="roomId" value={roomId} />
          <button className="button text-fail">Delete</button>
        </form>
      </div>
      {state.error && (
        <p role="alert" className="mt-3 text-fail">
          {state.error}
        </p>
      )}
      {state.inviteToken && <InviteLink token={state.inviteToken} />}
    </>
  );
}
