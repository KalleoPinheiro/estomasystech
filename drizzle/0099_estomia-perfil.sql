ALTER TABLE "clinical_conditions" ADD COLUMN "stoma_surgery_urgency" text;--> statement-breakpoint
ALTER TABLE "clinical_conditions" ADD COLUMN "stoma_preop_marking" boolean;--> statement-breakpoint
ALTER TABLE "clinical_conditions" ADD COLUMN "stoma_permanence" text;--> statement-breakpoint
ALTER TABLE "clinical_conditions" ADD COLUMN "stoma_construction" text;--> statement-breakpoint
ALTER TABLE "clinical_conditions" ADD COLUMN "stoma_quadrant" text;--> statement-breakpoint
ALTER TABLE "clinical_conditions" ADD CONSTRAINT "clinical_conditions_stoma_surgery_urgency_check" CHECK ("clinical_conditions"."stoma_surgery_urgency" IN ('elective', 'urgent'));--> statement-breakpoint
ALTER TABLE "clinical_conditions" ADD CONSTRAINT "clinical_conditions_stoma_permanence_check" CHECK ("clinical_conditions"."stoma_permanence" IN ('temporary', 'permanent'));--> statement-breakpoint
ALTER TABLE "clinical_conditions" ADD CONSTRAINT "clinical_conditions_stoma_construction_check" CHECK ("clinical_conditions"."stoma_construction" IN ('loop', 'end', 'double_barrel'));--> statement-breakpoint
ALTER TABLE "clinical_conditions" ADD CONSTRAINT "clinical_conditions_stoma_quadrant_check" CHECK ("clinical_conditions"."stoma_quadrant" IN ('right_upper', 'left_upper', 'right_lower', 'left_lower', 'midline'));