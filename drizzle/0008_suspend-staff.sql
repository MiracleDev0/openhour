ALTER TABLE "staff" ADD COLUMN "suspended_from" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "staff" ADD COLUMN "suspended_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "staff" ADD COLUMN "suspension_note" text;