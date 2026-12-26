import type { Language } from "@shellby/core/types";
import * as Y from "yjs";
import type { ReplayEvent } from "./replay.ts";

const SNAPSHOT_EVERY = 200;

/** Rebuilds the code at any moment. Going back starts from the nearest snapshot, not the beginning. */
export function createPlayer(events: ReplayEvent[]) {
  const edits = events.flatMap((event) => (event.kind === "edit" ? [event] : []));
  const snapshots: Uint8Array[] = []; // snapshots[n] holds the first n * SNAPSHOT_EVERY edits
  let document = new Y.Doc();
  let applied = 0;

  function goTo(target: number) {
    const snapshot = Math.min(Math.floor(target / SNAPSHOT_EVERY), snapshots.length - 1);
    if (target < applied || snapshot * SNAPSHOT_EVERY > applied) {
      document.destroy();
      document = new Y.Doc();
      if (snapshot >= 0) Y.applyUpdate(document, snapshots[snapshot]!);
      applied = Math.max(0, snapshot * SNAPSHOT_EVERY);
    }
    while (applied < target) {
      if (applied === snapshots.length * SNAPSHOT_EVERY) snapshots.push(Y.encodeStateAsUpdate(document));
      Y.applyUpdate(document, fromBase64(edits[applied]!.update));
      applied++;
    }
  }

  return {
    /** The code and language at a time in milliseconds. */
    seek(time: number): { code: string; language: Language } {
      const next = edits.findIndex(({ at }) => at > time);
      goTo(next === -1 ? edits.length : next);
      const language = document.getMap("meta").get("language") === "python" ? "python" : "javascript";
      return { code: document.getText(`code:${language}`).toString(), language };
    },
  };
}

const fromBase64 = (text: string) => Uint8Array.from(atob(text), (character) => character.charCodeAt(0));
