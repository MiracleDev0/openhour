ALTER TABLE "booking" ADD COLUMN "email_customer" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "business" ADD COLUMN "is_demo" boolean DEFAULT false NOT NULL;