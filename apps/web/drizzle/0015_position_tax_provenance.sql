ALTER TABLE "positions" ADD COLUMN "quantity_source" text;--> statement-breakpoint
ALTER TABLE "positions" ADD COLUMN "average_price_source" text;--> statement-breakpoint
ALTER TABLE "positions" ADD CONSTRAINT "positions_quantity_source_values" CHECK ("positions"."quantity_source" IS NULL OR "positions"."quantity_source" IN ('manual', 'institution'));--> statement-breakpoint
ALTER TABLE "positions" ADD CONSTRAINT "positions_average_price_source_values" CHECK ("positions"."average_price_source" IS NULL OR "positions"."average_price_source" IN ('manual', 'institution'));