ALTER TABLE "access_requests" ADD COLUMN "confirmation_hash" text;--> statement-breakpoint
ALTER TABLE "access_requests" ADD COLUMN "confirmation_expires_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_access_requests_confirmation" ON "access_requests" USING btree ("confirmation_hash");