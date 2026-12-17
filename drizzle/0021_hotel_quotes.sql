ALTER TABLE "trip_hotels" ADD COLUMN "status" text DEFAULT 'planned' NOT NULL;--> statement-breakpoint
ALTER TABLE "trip_hotels" ADD COLUMN "room_type" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "trip_hotels" ADD COLUMN "guest_count" integer;--> statement-breakpoint
ALTER TABLE "trip_hotels" ADD COLUMN "rating" double precision;--> statement-breakpoint
ALTER TABLE "trip_hotels" ADD COLUMN "review_count" integer;--> statement-breakpoint
ALTER TABLE "trip_hotels" ADD COLUMN "price_cents" integer;--> statement-breakpoint
ALTER TABLE "trip_hotels" ADD COLUMN "currency" text;--> statement-breakpoint
ALTER TABLE "trip_hotels" ADD COLUMN "price_includes_taxes" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "trip_hotels" ADD COLUMN "cancellation_deadline" text;--> statement-breakpoint
ALTER TABLE "trip_hotels" ADD COLUMN "timezone" text;--> statement-breakpoint
ALTER TABLE "trip_hotels" ADD COLUMN "refundable" boolean;--> statement-breakpoint
ALTER TABLE "trip_hotels" ADD COLUMN "source_url" text;--> statement-breakpoint
ALTER TABLE "trip_hotels" ADD COLUMN "credit_cents" integer;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "hotel_budget_cents" integer;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "hotel_budget_currency" text;
