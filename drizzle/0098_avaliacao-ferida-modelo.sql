ALTER TABLE "condition_assessments" ADD COLUMN "wound_classification" text;--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD COLUMN "tunnel_depth_mm" integer;--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD COLUMN "tunnel_clock" integer;--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD COLUMN "periwound_skin" text;--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD COLUMN "pain_at_dressing" integer;--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD COLUMN "biofilm_signs" text;--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD CONSTRAINT "condition_assessments_tunnel_clock_check" CHECK ("condition_assessments"."tunnel_clock" BETWEEN 1 AND 12);--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD CONSTRAINT "condition_assessments_pain_at_dressing_check" CHECK ("condition_assessments"."pain_at_dressing" BETWEEN 0 AND 10);