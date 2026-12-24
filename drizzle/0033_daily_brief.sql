CREATE TABLE "trip_briefs" (
	"trip_id" uuid NOT NULL,
	"date" date NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	"recipients" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "trip_briefs_trip_id_date_pk" PRIMARY KEY("trip_id","date")
);
--> statement-breakpoint
ALTER TABLE "notification_settings" ADD COLUMN "daily_brief" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "trip_briefs" ADD CONSTRAINT "trip_briefs_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_briefs" ENABLE ROW LEVEL SECURITY;
