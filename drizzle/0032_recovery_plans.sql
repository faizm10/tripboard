CREATE TABLE "recovery_plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"incident_id" uuid NOT NULL,
	"trip_id" uuid NOT NULL,
	"status" text DEFAULT 'ready' NOT NULL,
	"summary" text DEFAULT '' NOT NULL,
	"options" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"base_revision" integer DEFAULT 0 NOT NULL,
	"applied_option_id" text,
	"decided_by" text,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recovery_plans_incident_id_unique" UNIQUE("incident_id")
);
--> statement-breakpoint
ALTER TABLE "recovery_plans" ADD CONSTRAINT "recovery_plans_incident_id_tripguard_incidents_id_fk" FOREIGN KEY ("incident_id") REFERENCES "public"."tripguard_incidents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recovery_plans" ADD CONSTRAINT "recovery_plans_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "recovery_plans_trip_idx" ON "recovery_plans" USING btree ("trip_id");--> statement-breakpoint
ALTER TABLE "recovery_plans" ENABLE ROW LEVEL SECURITY;
