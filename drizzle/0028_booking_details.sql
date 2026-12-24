CREATE TABLE "trip_booking_details" (
	"trip_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"ref_id" uuid NOT NULL,
	"confirmation_code" text DEFAULT '' NOT NULL,
	"traveler_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL,
	"monitored" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trip_booking_details_kind_ref_id_pk" PRIMARY KEY("kind","ref_id")
);
--> statement-breakpoint
ALTER TABLE "trip_booking_details" ADD CONSTRAINT "trip_booking_details_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "trip_booking_details_trip_idx" ON "trip_booking_details" USING btree ("trip_id");--> statement-breakpoint
ALTER TABLE "trip_booking_details" ENABLE ROW LEVEL SECURITY;
