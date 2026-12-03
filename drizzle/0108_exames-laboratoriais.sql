CREATE TABLE "patient_lab_exams" (
	"id" text PRIMARY KEY NOT NULL,
	"clinic_id" text NOT NULL,
	"patient_id" text NOT NULL,
	"exam_date" text NOT NULL,
	"content" text,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "patient_lab_exams" ADD CONSTRAINT "patient_lab_exams_clinic_id_clinics_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "public"."clinics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_lab_exams" ADD CONSTRAINT "patient_lab_exams_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_patient_lab_exams_patient" ON "patient_lab_exams" USING btree ("clinic_id","patient_id","exam_date");--> statement-breakpoint
ALTER TABLE "patient_lab_exams" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "clinic_isolation" ON "patient_lab_exams" USING ("clinic_id" = current_setting('app.clinic_id', true)) WITH CHECK ("clinic_id" = current_setting('app.clinic_id', true));--> statement-breakpoint
ALTER TABLE "patient_lab_exams" FORCE ROW LEVEL SECURITY;