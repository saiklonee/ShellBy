import type { Language } from "@shellby/core/types";
import { useCallback, useRef, useState } from "react";
import type { RunView } from "../../lib/run-view.ts";

/** Follows the room's latest run. The room only says that a run changed, and this fetches it. */
export function useRun(roomId: string) {
  const [run, setRun] = useState<RunView | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string>();
  const requests = useRef({ sent: 0, shown: 0 });

  const load = useCallback(async (url: string) => {
    const request = ++requests.current.sent;
    const response = await fetch(url).catch(() => null);
    if (!response?.ok) return; // offline: the next message or reconnection loads it again
    const latest = await response.json();
    // Answers can arrive out of order, and an old one must not replace a newer one.
    if (request < requests.current.shown) return;
    requests.current.shown = request;
    setRun(latest);
  }, []);

  const onMessage = useCallback(
    (message: string) => {
      if (message === "synced") return void load(`/api/rooms/${roomId}/runs`);
      const { type, runId } = JSON.parse(message);
      if (type === "run-changed") void load(`/api/runs/${runId}`);
    },
    [load, roomId],
  );

  async function start(language: Language, code: string) {
    setStarting(true);
    setError(undefined);
    try {
      const response = await fetch(`/api/rooms/${roomId}/runs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language, code }),
      });
      if (!response.ok) setError((await response.json()).error);
      await load(`/api/rooms/${roomId}/runs`);
    } catch {
      setError("Your code wasn't sent. Check your connection, then try again.");
    }
    setStarting(false);
  }

  return { run, error, start, onMessage, busy: starting || run?.status === "queued" || run?.status === "running" };
}
