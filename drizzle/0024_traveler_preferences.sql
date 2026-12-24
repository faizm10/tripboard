CREATE TABLE "traveler_profiles" (
	"user_id" text PRIMARY KEY NOT NULL,
	"preferences" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trip_preferences" (
	"trip_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"preferences" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trip_preferences_trip_id_user_id_pk" PRIMARY KEY("trip_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "trip_preferences" ADD CONSTRAINT "trip_preferences_trip_id_user_id_trip_members_trip_id_user_id_fk" FOREIGN KEY ("trip_id","user_id") REFERENCES "public"."trip_members"("trip_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Tripboard reaches Postgres only through the server; RLS with no policies keeps the anon key out.
ALTER TABLE "traveler_profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "trip_preferences" ENABLE ROW LEVEL SECURITY;
