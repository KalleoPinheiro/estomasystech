CREATE TABLE "access_requests" (
	"id" text PRIMARY KEY NOT NULL,
	"full_name" text NOT NULL,
	"email" text NOT NULL,
	"email_hash" text NOT NULL,
	"registry" text NOT NULL,
	"status" text NOT NULL,
	"cpf" text,
	"phone" text,
	"created_at" timestamp with time zone NOT NULL,
	"confirmed_at" timestamp with time zone,
	"decided_at" timestamp with time zone,
	"decided_by" text,
	"clinic_id" text,
	"refusal_note" text,
	CONSTRAINT "access_requests_status_check" CHECK ("access_requests"."status" IN ('pending', 'confirmed', 'approved', 'refused')),
	CONSTRAINT "access_requests_contact_check" CHECK (("access_requests"."status" = 'confirmed') = ("access_requests"."cpf" IS NOT NULL) AND ("access_requests"."status" = 'confirmed') = ("access_requests"."phone" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "access_requests" ADD CONSTRAINT "access_requests_clinic_id_clinics_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "public"."clinics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_access_requests_open_email" ON "access_requests" USING btree ("email_hash") WHERE "access_requests"."status" IN ('pending', 'confirmed');--> statement-breakpoint
CREATE INDEX "idx_access_requests_status" ON "access_requests" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "idx_access_requests_clinic" ON "access_requests" USING btree ("clinic_id");--> statement-breakpoint
ALTER TABLE "access_requests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "clinic_isolation" ON "access_requests" USING ("clinic_id" = current_setting('app.clinic_id', true)) WITH CHECK ("clinic_id" = current_setting('app.clinic_id', true));--> statement-breakpoint
ALTER TABLE "access_requests" FORCE ROW LEVEL SECURITY;
