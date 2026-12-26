import type { Scorecard } from "@shellby/core/schemas";
import type { Language, RunResult, RunStatus, TestCase } from "@shellby/core/types";
import { sql } from "drizzle-orm";
import { customType, index, integer, jsonb, pgEnum, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth-schema.ts";

export type QuestionTest = TestCase & { hidden: boolean };

const bytea = customType<{ data: Uint8Array; driverData: Buffer }>({
  dataType: () => "bytea",
  toDriver: (bytes) => Buffer.from(bytes),
});
const time = (name: string) => timestamp(name, { withTimezone: true });

export const difficulty = pgEnum("difficulty", ["easy", "medium", "hard"]);
export const language = pgEnum("language", ["javascript", "python"] satisfies [Language, ...Language[]]);
export const roomStatus = pgEnum("room_status", ["waiting", "live", "ended"]);
export const requester = pgEnum("requester", ["interviewer", "candidate"]);
export const runStatus = pgEnum("run_status", [
  "queued",
  "running",
  "passed",
  "failed",
  "runtime_error",
  "timed_out",
  "memory_limit",
  "output_limit",
  "internal_error",
] satisfies [RunStatus, ...RunStatus[]]);

/** Saved by `sync`. Runs and the end of the interview are already in their own tables. */
export type RoomEvent =
  | { kind: "edit"; payload: { update: string } } // several Yjs updates merged into one, as base64
  | { kind: "language"; payload: { language: Language } }
  | { kind: "joined" | "left"; payload: { role: "interviewer" | "candidate" } };
export const eventKind = pgEnum("event_kind", ["edit", "language", "joined", "left"] satisfies [
  RoomEvent["kind"],
  ...RoomEvent["kind"][],
]);

export const questions = pgTable("questions", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  prompt: text("prompt").notNull(),
  difficulty: difficulty("difficulty").notNull(),
  entrypoints: jsonb("entrypoints").$type<Record<Language, string>>().notNull(),
  starterCode: jsonb("starter_code").$type<Record<Language, string>>().notNull(),
  tests: jsonb("tests").$type<QuestionTest[]>().notNull(),
});

export const rooms = pgTable(
  "rooms",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    interviewerId: text("interviewer_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    questionId: uuid("question_id")
      .notNull()
      .references(() => questions.id),
    status: roomStatus("status").notNull().default("waiting"),
    inviteHash: text("invite_hash").notNull().unique(),
    invitedAt: time("invited_at").notNull().defaultNow(),
    candidateName: text("candidate_name"),
    candidateSessionHash: text("candidate_session_hash"),
    ydoc: bytea("ydoc"),
    createdAt: time("created_at").notNull().defaultNow(),
    startedAt: time("started_at"),
    endedAt: time("ended_at"),
  },
  (room) => [index("rooms_interviewer").on(room.interviewerId)],
);

export const runs = pgTable(
  "runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    roomId: uuid("room_id")
      .notNull()
      .references(() => rooms.id, { onDelete: "cascade" }),
    requestedBy: requester("requested_by").notNull(),
    language: language("language").notNull(),
    code: text("code").notNull(),
    status: runStatus("status").notNull().default("queued"),
    result: jsonb("result").$type<RunResult>(),
    createdAt: time("created_at").notNull().defaultNow(),
    finishedAt: time("finished_at"),
  },
  (run) => [
    index("runs_room_created").on(run.roomId, run.createdAt),
    // The database itself refuses a second active run, even if two requests arrive together.
    uniqueIndex("runs_one_active_per_room")
      .on(run.roomId)
      .where(sql`${run.status} in ('queued', 'running')`),
  ],
);

export const roomEvents = pgTable(
  "room_events",
  {
    roomId: uuid("room_id")
      .notNull()
      .references(() => rooms.id, { onDelete: "cascade" }),
    seq: integer("seq").notNull(),
    at: time("at").notNull(),
    kind: eventKind("kind").notNull(),
    payload: jsonb("payload").$type<RoomEvent["payload"]>().notNull(),
  },
  (event) => [primaryKey({ columns: [event.roomId, event.seq] })],
);

export const scorecards = pgTable("scorecards", {
  roomId: uuid("room_id")
    .primaryKey()
    .references(() => rooms.id, { onDelete: "cascade" }),
  ratings: jsonb("ratings").$type<Scorecard["ratings"]>().notNull(),
  notes: text("notes").notNull(),
  updatedAt: time("updated_at").notNull().defaultNow(),
});

/** One row for each paid request. The output stays null if the request failed. */
export const aiOutputs = pgTable(
  "ai_outputs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    roomId: uuid("room_id")
      .notNull()
      .references(() => rooms.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    inputHash: text("input_hash").notNull(),
    output: jsonb("output").$type<unknown>(),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (row) => [index("ai_outputs_room").on(row.roomId, row.inputHash)],
);
