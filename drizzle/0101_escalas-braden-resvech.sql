ALTER TABLE "condition_assessments" ADD COLUMN "braden_sensory" integer;--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD COLUMN "braden_moisture" integer;--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD COLUMN "braden_activity" integer;--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD COLUMN "braden_mobility" integer;--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD COLUMN "braden_nutrition" integer;--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD COLUMN "braden_friction" integer;--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD COLUMN "resvech_dimension" integer;--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD COLUMN "resvech_depth" integer;--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD COLUMN "resvech_edges" integer;--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD COLUMN "resvech_tissue" integer;--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD COLUMN "resvech_exudate" integer;--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD COLUMN "resvech_infection_signs" text;--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD CONSTRAINT "condition_assessments_braden_sensory_check" CHECK ("condition_assessments"."braden_sensory" BETWEEN 1 AND 4);--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD CONSTRAINT "condition_assessments_braden_moisture_check" CHECK ("condition_assessments"."braden_moisture" BETWEEN 1 AND 4);--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD CONSTRAINT "condition_assessments_braden_activity_check" CHECK ("condition_assessments"."braden_activity" BETWEEN 1 AND 4);--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD CONSTRAINT "condition_assessments_braden_mobility_check" CHECK ("condition_assessments"."braden_mobility" BETWEEN 1 AND 4);--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD CONSTRAINT "condition_assessments_braden_nutrition_check" CHECK ("condition_assessments"."braden_nutrition" BETWEEN 1 AND 4);--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD CONSTRAINT "condition_assessments_braden_friction_check" CHECK ("condition_assessments"."braden_friction" BETWEEN 1 AND 3);--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD CONSTRAINT "condition_assessments_resvech_dimension_check" CHECK ("condition_assessments"."resvech_dimension" BETWEEN 0 AND 6);--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD CONSTRAINT "condition_assessments_resvech_depth_check" CHECK ("condition_assessments"."resvech_depth" BETWEEN 0 AND 4);--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD CONSTRAINT "condition_assessments_resvech_edges_check" CHECK ("condition_assessments"."resvech_edges" BETWEEN 0 AND 4);--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD CONSTRAINT "condition_assessments_resvech_tissue_check" CHECK ("condition_assessments"."resvech_tissue" BETWEEN 0 AND 4);--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD CONSTRAINT "condition_assessments_resvech_exudate_check" CHECK ("condition_assessments"."resvech_exudate" BETWEEN 0 AND 4);