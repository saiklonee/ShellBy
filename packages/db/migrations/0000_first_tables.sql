CREATE TYPE "public"."difficulty" AS ENUM('easy', 'medium', 'hard');--> statement-breakpoint
CREATE TYPE "public"."language" AS ENUM('javascript', 'python');--> statement-breakpoint
CREATE TYPE "public"."requester" AS ENUM('interviewer', 'candidate');--> statement-breakpoint
CREATE TYPE "public"."room_status" AS ENUM('waiting', 'live', 'ended');--> statement-breakpoint
CREATE TYPE "public"."run_status" AS ENUM('queued', 'running', 'passed', 'failed', 'runtime_error', 'timed_out', 'memory_limit', 'output_limit', 'internal_error');--> statement-breakpoint
CREATE TABLE "questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"prompt" text NOT NULL,
	"difficulty" "difficulty" NOT NULL,
	"entrypoints" jsonb NOT NULL,
	"starter_code" jsonb NOT NULL,
	"tests" jsonb NOT NULL,
	CONSTRAINT "questions_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "rooms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"interviewer_id" text NOT NULL,
	"question_id" uuid NOT NULL,
	"status" "room_status" DEFAULT 'waiting' NOT NULL,
	"invite_hash" text NOT NULL,
	"candidate_name" text,
	"candidate_session_hash" text,
	"ydoc" "bytea",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	CONSTRAINT "rooms_invite_hash_unique" UNIQUE("invite_hash")
);
--> statement-breakpoint
CREATE TABLE "runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"room_id" uuid NOT NULL,
	"requested_by" "requester" NOT NULL,
	"language" "language" NOT NULL,
	"code" text NOT NULL,
	"status" "run_status" DEFAULT 'queued' NOT NULL,
	"result" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_question_id_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."questions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_room_id_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."rooms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "rooms_interviewer" ON "rooms" USING btree ("interviewer_id");--> statement-breakpoint
CREATE INDEX "runs_room_created" ON "runs" USING btree ("room_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "runs_one_active_per_room" ON "runs" USING btree ("room_id") WHERE "runs"."status" in ('queued', 'running');