CREATE TABLE "place_hours" (
	"place_id" text PRIMARY KEY NOT NULL,
	"provider" text NOT NULL,
	"weekday_descriptions" jsonb,
	"regular_hours" jsonb,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "place_hours" ENABLE ROW LEVEL SECURITY;
