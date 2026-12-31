CREATE TABLE "connected_app_limits" (
	"key" text PRIMARY KEY NOT NULL,
	"window_start" timestamp with time zone DEFAULT now() NOT NULL,
	"calls" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "connected_app_places" (
	"user_id" text NOT NULL,
	"place_id" text NOT NULL,
	"place" jsonb NOT NULL,
	"found_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "connected_app_places_user_id_place_id_pk" PRIMARY KEY("user_id","place_id")
);
--> statement-breakpoint
CREATE TABLE "trip_drafts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trip_id" uuid NOT NULL,
	"created_by" text NOT NULL,
	"created_by_name" text NOT NULL,
	"app_name" text NOT NULL,
	"changes" jsonb NOT NULL,
	"base_revision" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"decided_by" text,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "trip_drafts" ADD CONSTRAINT "trip_drafts_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "trip_drafts_trip_status_idx" ON "trip_drafts" USING btree ("trip_id","status");--> statement-breakpoint
ALTER TABLE "trip_drafts" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "connected_app_places" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "connected_app_limits" ENABLE ROW LEVEL SECURITY;
