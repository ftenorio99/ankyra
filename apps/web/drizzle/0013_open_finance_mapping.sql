ALTER TABLE "investments" ADD COLUMN "mapping_status" text DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE "investments" ADD COLUMN "mapping_source" text DEFAULT 'automatic' NOT NULL;--> statement-breakpoint
ALTER TABLE "investments" ADD COLUMN "asset_class" text;--> statement-breakpoint
ALTER TABLE "investments" ADD COLUMN "suggested_asset_class" text;--> statement-breakpoint
ALTER TABLE "investments" ADD COLUMN "position_id" uuid;--> statement-breakpoint
ALTER TABLE "investments" ADD CONSTRAINT "investments_position_id_positions_id_fk" FOREIGN KEY ("position_id") REFERENCES "public"."positions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "investments" ADD CONSTRAINT "investments_mapping_status_values" CHECK ("investments"."mapping_status" IN ('mapped', 'suggested', 'pending', 'outside_strategy'));--> statement-breakpoint
ALTER TABLE "investments" ADD CONSTRAINT "investments_mapping_source_values" CHECK ("investments"."mapping_source" IN ('automatic', 'manual'));--> statement-breakpoint
ALTER TABLE "investments" ADD CONSTRAINT "investments_mapped_has_class" CHECK ("investments"."mapping_status" <> 'mapped' OR "investments"."asset_class" IS NOT NULL);