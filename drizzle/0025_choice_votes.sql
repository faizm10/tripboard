CREATE TABLE "trip_choice_votes" (
	"trip_id" uuid NOT NULL,
	"place_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trip_choice_votes_place_id_user_id_pk" PRIMARY KEY("place_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "trip_choice_votes" ADD CONSTRAINT "trip_choice_votes_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_choice_votes" ADD CONSTRAINT "trip_choice_votes_place_id_trip_places_id_fk" FOREIGN KEY ("place_id") REFERENCES "public"."trip_places"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "trip_choice_votes_trip_idx" ON "trip_choice_votes" USING btree ("trip_id");--> statement-breakpoint
ALTER TABLE "trip_choice_votes" ENABLE ROW LEVEL SECURITY;
