ALTER TABLE "clinical_conditions" ADD COLUMN "etiology" text;--> statement-breakpoint
ALTER TABLE "clinical_conditions" ADD COLUMN "chronicity" text;--> statement-breakpoint
ALTER TABLE "clinical_conditions" ADD COLUMN "recurrent" boolean;--> statement-breakpoint
ALTER TABLE "clinical_conditions" ADD CONSTRAINT "clinical_conditions_etiology_check" CHECK ("clinical_conditions"."etiology" IN ('pressure_injury', 'burn', 'dehiscence', 'malignant', 'radiodermatitis', 'skin_tear', 'incontinence_dermatitis', 'marsi', 'peristomal_dermatitis', 'kennedy_terminal', 'venous', 'arterial', 'mixed', 'diabetic_foot', 'other'));--> statement-breakpoint
ALTER TABLE "clinical_conditions" ADD CONSTRAINT "clinical_conditions_chronicity_check" CHECK ("clinical_conditions"."chronicity" IN ('acute', 'chronic'));