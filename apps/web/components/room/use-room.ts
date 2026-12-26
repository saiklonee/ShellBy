import { HocuspocusProvider, WebSocketStatus } from "@hocuspocus/provider";
import type { Language } from "@shellby/core/types";
import { useEffect, useState } from "react";
import * as Y from "yjs";

export type Person = { id: number; name: string; role: "interviewer" | "candidate" };

/** Connects to the room's shared document and follows its language, people and messages. */
export function useRoom(options: {
  roomId: string;
  syncUrl: string;
  name: string;
  role: Person["role"];
  ended: boolean;
  onMessage: (message: string) => void;
}) {
  const { roomId, syncUrl, name, role, ended, onMessage } = options;
  const [provider, setProvider] = useState<HocuspocusProvider | null>(null);
  const [synced, setSynced] = useState(false);
  const [online, setOnline] = useState(true);
  const [language, setLanguage] = useState<Language>("javascript");
  const [people, setPeople] = useState<Person[]>([]);

  useEffect(() => {
    let active = true;
    const document = new Y.Doc();
    const meta = document.getMap("meta");
    meta.observe(() => setLanguage(meta.get("language") === "python" ? "python" : "javascript"));

    /** Called before every connection. Keeps trying, because the network may be coming back. */
    const getPass = async () => {
      while (active) {
        try {
          const response = await fetch(`/api/rooms/${roomId}/sync-token`);
          const pass = response.ok ? await response.json() : null;
          // Access was removed, or the interview ended while this page was away. Loading the
          // page again also drops any edits that were made too late.
          if (response.status === 403 || (pass && pass.ended !== ended)) window.location.reload();
          else if (pass) return pass.token as string;
        } catch {
          // offline
        }
        await new Promise((resolve) => setTimeout(resolve, 1_000));
      }
      return "";
    };

    const room = new HocuspocusProvider({
      url: syncUrl,
      name: `room:${roomId}`,
      document,
      token: getPass,
      onStatus: ({ status }) => {
        if (status === WebSocketStatus.Disconnected) setOnline(false);
      },
      onSynced: () => {
        setSynced(true);
        setOnline(true);
        onMessage("synced"); // messages may have been missed while away
      },
      onStateless: ({ payload }) => onMessage(payload),
      onAwarenessChange: ({ states }) =>
        setPeople(
          states.flatMap(({ clientId, user }) =>
            user ? [{ id: clientId, name: String(user.name).slice(0, 40), role: user.role === "interviewer" ? "interviewer" : "candidate" }] : [],
          ),
        ),
    });
    room.setAwarenessField("user", { name, role });
    setProvider(room);
    return () => {
      active = false;
      room.destroy();
      document.destroy();
    };
  }, [roomId, syncUrl, name, role, ended, onMessage]);

  return { provider, synced, online, language, people };
}
