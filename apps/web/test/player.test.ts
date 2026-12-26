import { expect, test } from "vitest";
import * as Y from "yjs";
import { createPlayer } from "../lib/player.ts";
import type { ReplayEvent } from "../lib/replay.ts";

/** 500 edits, one a second, that also delete. `codes[i]` is the code after edit i. */
function history() {
  const document = new Y.Doc();
  const text = document.getText("code:javascript");
  const events: ReplayEvent[] = [];
  const codes: string[] = [];
  document.on("update", (update: Uint8Array) => {
    events.push({ seq: events.length + 1, at: events.length * 1000, kind: "edit", update: Buffer.from(update).toString("base64") });
    codes.push(text.toString());
  });
  for (let i = 0; i < 500; i++) {
    if (i % 3 === 2) text.delete(0, 1);
    else text.insert(i % 7 && text.length ? 1 : 0, String(i));
  }
  return { events, codes };
}

test("jumping anywhere, forwards or backwards, shows the code of that moment", () => {
  const { events, codes } = history();
  const player = createPlayer(events);
  for (const i of [0, 499, 3, 201, 200, 199, 450, 401, 0, 499]) {
    expect(player.seek(i * 1000).code).toBe(codes[i]);
    expect(player.seek(i * 1000 + 999).code).toBe(codes[i]);
  }
});

test("before the first event there is no code", () => {
  expect(createPlayer(history().events).seek(-1)).toEqual({ code: "", language: "javascript" });
});
