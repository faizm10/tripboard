ALTER TABLE "trip_places" ADD COLUMN "day_stop_type" text DEFAULT 'must-do' NOT NULL;--> statement-breakpoint
ALTER TABLE "trip_places" ADD COLUMN "day_choice_group" text;--> statement-breakpoint
ALTER TABLE "trip_places" ADD COLUMN "day_choice_selected" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "trip_places_one_day_choice" ON "trip_places" USING btree ("trip_id","planned_date","day_choice_group") WHERE "trip_places"."day_choice_selected";--> statement-breakpoint
ALTER TABLE "trip_places" ADD CONSTRAINT "trip_places_valid_day_choice" CHECK ((
      ("trip_places"."day_stop_type" = 'pick-one' AND "trip_places"."planned_date" IS NOT NULL AND "trip_places"."day_choice_group" IS NOT NULL AND length(trim("trip_places"."day_choice_group")) > 0)
      OR ("trip_places"."day_stop_type" IN ('must-do', 'optional') AND "trip_places"."day_choice_group" IS NULL AND NOT "trip_places"."day_choice_selected")
    ) AND ("trip_places"."planned_date" IS NOT NULL OR "trip_places"."day_stop_type" = 'must-do'));