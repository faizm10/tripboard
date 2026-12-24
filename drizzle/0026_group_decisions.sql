CREATE TABLE "trip_decisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trip_id" uuid NOT NULL,
	"text" text NOT NULL,
	"created_by" text NOT NULL,
	"created_by_name" text DEFAULT 'Someone' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "trip_decisions" ADD CONSTRAINT "trip_decisions_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "trip_decisions_trip_idx" ON "trip_decisions" USING btree ("trip_id","created_at");--> statement-breakpoint
ALTER TABLE "trip_decisions" ENABLE ROW LEVEL SECURITY;
