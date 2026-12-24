CREATE TABLE "tripguard_incidents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trip_id" uuid NOT NULL,
	"monitor_id" uuid,
	"kind" text NOT NULL,
	"severity" text NOT NULL,
	"fingerprint" text NOT NULL,
	"title" text NOT NULL,
	"detail" text DEFAULT '' NOT NULL,
	"subject_key" text NOT NULL,
	"impact" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"detected_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone,
	CONSTRAINT "tripguard_incidents_fingerprint_unique" UNIQUE("fingerprint")
);
--> statement-breakpoint
CREATE TABLE "tripguard_monitors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trip_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"subject_key" text NOT NULL,
	"next_check_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_checked_at" timestamp with time zone,
	"last_state" jsonb,
	"last_error" text,
	"active_until" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tripguard_incidents" ADD CONSTRAINT "tripguard_incidents_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tripguard_incidents" ADD CONSTRAINT "tripguard_incidents_monitor_id_tripguard_monitors_id_fk" FOREIGN KEY ("monitor_id") REFERENCES "public"."tripguard_monitors"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tripguard_monitors" ADD CONSTRAINT "tripguard_monitors_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tripguard_incidents_trip_idx" ON "tripguard_incidents" USING btree ("trip_id","status","detected_at");--> statement-breakpoint
CREATE UNIQUE INDEX "tripguard_monitors_subject_unique" ON "tripguard_monitors" USING btree ("trip_id","kind","subject_key");--> statement-breakpoint
CREATE INDEX "tripguard_monitors_due_idx" ON "tripguard_monitors" USING btree ("next_check_at");--> statement-breakpoint
ALTER TABLE "tripguard_monitors" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tripguard_incidents" ENABLE ROW LEVEL SECURITY;
