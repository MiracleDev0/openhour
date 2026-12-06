CREATE TABLE "booking" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" text NOT NULL,
	"staff_id" uuid NOT NULL,
	"service_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"blocked" "tstzrange" NOT NULL,
	"status" text NOT NULL,
	"hold_expires_at" timestamp with time zone,
	"price_kobo" integer NOT NULL,
	"deposit_kobo" integer DEFAULT 0 NOT NULL,
	"manage_token_hash" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "booking_status_check" CHECK ("booking"."status" in ('held', 'confirmed', 'completed', 'no_show', 'cancelled', 'expired')),
	CONSTRAINT "booking_times_check" CHECK ("booking"."starts_at" < "booking"."ends_at"),
	CONSTRAINT "booking_money_check" CHECK ("booking"."deposit_kobo" >= 0 and "booking"."deposit_kobo" <= "booking"."price_kobo")
);
--> statement-breakpoint
CREATE TABLE "booking_event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_id" uuid NOT NULL,
	"type" text NOT NULL,
	"from_status" text,
	"to_status" text,
	"actor_type" text NOT NULL,
	"actor_id" text,
	"data" jsonb,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "customer" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" text NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"phone" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "booking" ADD CONSTRAINT "booking_business_id_business_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."business"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking" ADD CONSTRAINT "booking_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking" ADD CONSTRAINT "booking_service_id_service_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."service"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking" ADD CONSTRAINT "booking_customer_id_customer_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customer"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_event" ADD CONSTRAINT "booking_event_booking_id_booking_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."booking"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer" ADD CONSTRAINT "customer_business_id_business_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."business"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "booking_business_starts_idx" ON "booking" USING btree ("business_id","starts_at");--> statement-breakpoint
CREATE INDEX "booking_staff_starts_idx" ON "booking" USING btree ("staff_id","starts_at");--> statement-breakpoint
CREATE INDEX "booking_status_hold_idx" ON "booking" USING btree ("status","hold_expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "booking_idempotency_unique" ON "booking" USING btree ("business_id","idempotency_key");--> statement-breakpoint
CREATE UNIQUE INDEX "booking_manage_token_unique" ON "booking" USING btree ("manage_token_hash");--> statement-breakpoint
CREATE INDEX "booking_event_booking_idx" ON "booking_event" USING btree ("booking_id","at");--> statement-breakpoint
CREATE UNIQUE INDEX "customer_business_email_unique" ON "customer" USING btree ("business_id",lower("email"));--> statement-breakpoint
-- One person can't have two held or confirmed bookings whose blocked time
-- overlaps. A violation raises SQLSTATE 23P01, which the app reports as
-- "someone just booked that time". (Hand-written: Drizzle can't express EXCLUDE.)
ALTER TABLE "booking" ADD CONSTRAINT "booking_no_overlap" EXCLUDE USING gist ("staff_id" WITH =, "blocked" WITH &&) WHERE ("status" IN ('held', 'confirmed'));
