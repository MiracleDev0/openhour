ALTER TABLE "booking" ADD COLUMN "customer_name" text;--> statement-breakpoint
UPDATE "booking" SET "customer_name" = "customer"."name" FROM "customer" WHERE "customer"."id" = "booking"."customer_id";--> statement-breakpoint
ALTER TABLE "booking" ALTER COLUMN "customer_name" SET NOT NULL;
