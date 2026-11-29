ALTER TABLE "condition_assessments" ADD COLUMN "stoma_mucosa_color" text;--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD COLUMN "stoma_shape" text;--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD COLUMN "stoma_diameter_mm" integer;--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD COLUMN "stoma_height" text;--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD COLUMN "stoma_height_mm" integer;--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD COLUMN "stoma_drainage_angle" text;--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD COLUMN "stoma_effluent" text;--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD COLUMN "stoma_output_ml" integer;--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD COLUMN "appliance_pieces" text;--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD COLUMN "appliance_bag" text;--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD COLUMN "appliance_plate" text;--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD COLUMN "appliance_cut" text;--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD COLUMN "appliance_change_days" integer;--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD COLUMN "stoma_adjuvants" text;--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD COLUMN "stoma_self_care" text;--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD COLUMN "appliance_source" text;--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD COLUMN "gastro_catheter" text;--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD COLUMN "gastro_french" integer;--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD COLUMN "gastro_balloon_ml" integer;--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD COLUMN "gastro_bumper_cm" integer;--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD COLUMN "gastro_rotation_free" boolean;--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD COLUMN "gastro_last_change" date;--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD CONSTRAINT "condition_assessments_stoma_mucosa_color_check" CHECK ("condition_assessments"."stoma_mucosa_color" IN ('bright_red', 'pink', 'pale', 'cyanotic', 'necrotic'));--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD CONSTRAINT "condition_assessments_stoma_shape_check" CHECK ("condition_assessments"."stoma_shape" IN ('round', 'oval', 'irregular'));--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD CONSTRAINT "condition_assessments_stoma_diameter_mm_check" CHECK ("condition_assessments"."stoma_diameter_mm" BETWEEN 0 AND 200);--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD CONSTRAINT "condition_assessments_stoma_height_check" CHECK ("condition_assessments"."stoma_height" IN ('protruding', 'flush', 'retracted', 'prolapsed'));--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD CONSTRAINT "condition_assessments_stoma_height_mm_check" CHECK ("condition_assessments"."stoma_height_mm" BETWEEN 0 AND 200);--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD CONSTRAINT "condition_assessments_stoma_drainage_angle_check" CHECK ("condition_assessments"."stoma_drainage_angle" IN ('central', 'upper', 'lower', 'lateral'));--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD CONSTRAINT "condition_assessments_stoma_effluent_check" CHECK ("condition_assessments"."stoma_effluent" IN ('formed', 'pasty', 'semi_liquid', 'liquid', 'urine', 'gastric'));--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD CONSTRAINT "condition_assessments_stoma_output_ml_check" CHECK ("condition_assessments"."stoma_output_ml" BETWEEN 0 AND 20000);--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD CONSTRAINT "condition_assessments_appliance_pieces_check" CHECK ("condition_assessments"."appliance_pieces" IN ('one_piece', 'two_piece'));--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD CONSTRAINT "condition_assessments_appliance_bag_check" CHECK ("condition_assessments"."appliance_bag" IN ('drainable', 'closed', 'urostomy'));--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD CONSTRAINT "condition_assessments_appliance_plate_check" CHECK ("condition_assessments"."appliance_plate" IN ('flat', 'convex'));--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD CONSTRAINT "condition_assessments_appliance_cut_check" CHECK ("condition_assessments"."appliance_cut" IN ('precut', 'cut_to_fit', 'moldable'));--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD CONSTRAINT "condition_assessments_appliance_change_days_check" CHECK ("condition_assessments"."appliance_change_days" BETWEEN 1 AND 30);--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD CONSTRAINT "condition_assessments_appliance_source_check" CHECK ("condition_assessments"."appliance_source" IN ('public_program', 'health_plan', 'purchase'));--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD CONSTRAINT "condition_assessments_gastro_catheter_check" CHECK ("condition_assessments"."gastro_catheter" IN ('balloon_tube', 'low_profile', 'internal_bumper'));--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD CONSTRAINT "condition_assessments_gastro_french_check" CHECK ("condition_assessments"."gastro_french" BETWEEN 6 AND 40);--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD CONSTRAINT "condition_assessments_gastro_balloon_ml_check" CHECK ("condition_assessments"."gastro_balloon_ml" BETWEEN 0 AND 30);--> statement-breakpoint
ALTER TABLE "condition_assessments" ADD CONSTRAINT "condition_assessments_gastro_bumper_cm_check" CHECK ("condition_assessments"."gastro_bumper_cm" BETWEEN 0 AND 30);