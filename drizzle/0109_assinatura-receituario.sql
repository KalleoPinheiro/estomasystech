CREATE TABLE "prescription_signatures" (
	"prescription_id" text PRIMARY KEY NOT NULL,
	"clinic_id" text NOT NULL,
	"signed_by" text NOT NULL,
	"signed_pdf" text,
	"signed_pdf_sha256" text NOT NULL,
	"signer_cert_subject" text NOT NULL,
	"signer_cert_serial" text NOT NULL,
	"signer_cert_issuer" text NOT NULL,
	"signature_policy" text NOT NULL,
	"psc_provider" text NOT NULL,
	"signed_at" timestamp with time zone NOT NULL,
	"tsa_timestamp_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX "uq_nursing_prescriptions_id_clinic" ON "nursing_prescriptions" USING btree ("id","clinic_id");--> statement-breakpoint
ALTER TABLE "prescription_signatures" ADD CONSTRAINT "prescription_signatures_clinic_id_clinics_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "public"."clinics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prescription_signatures" ADD CONSTRAINT "fk_prescription_signatures_prescription_clinic" FOREIGN KEY ("prescription_id","clinic_id") REFERENCES "public"."nursing_prescriptions"("id","clinic_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_prescription_signatures_clinic" ON "prescription_signatures" USING btree ("clinic_id","signed_at");--> statement-breakpoint
ALTER TABLE "prescription_signatures" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "clinic_isolation" ON "prescription_signatures" USING ("clinic_id" = current_setting('app.clinic_id', true)) WITH CHECK ("clinic_id" = current_setting('app.clinic_id', true));--> statement-breakpoint
ALTER TABLE "prescription_signatures" FORCE ROW LEVEL SECURITY;