CREATE TABLE "messaging_links" (
	"user_id" text PRIMARY KEY NOT NULL,
	"platform" text DEFAULT 'imessage' NOT NULL,
	"handle" text NOT NULL,
	"assignment_id" text NOT NULL,
	"assigned_number" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"photon_user_id" text,
	"agent_id" text,
	"space_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"activated_at" timestamp with time zone,
	CONSTRAINT "messaging_links_handle_unique" UNIQUE("handle")
);
--> statement-breakpoint
ALTER TABLE "messaging_links" ENABLE ROW LEVEL SECURITY;
