CREATE TABLE "positions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"code" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"asset_class" text,
	"mapping" text NOT NULL,
	"value_cents" bigint NOT NULL,
	"quantity" numeric,
	"average_price_cents" bigint,
	"origin" text DEFAULT 'manual' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "positions_code_length" CHECK (length(btrim("positions"."code")) BETWEEN 1 AND 60),
	CONSTRAINT "positions_mapping_values" CHECK ("positions"."mapping" IN ('automatic', 'manual', 'pending')),
	CONSTRAINT "positions_automatic_has_class" CHECK ("positions"."mapping" <> 'automatic' OR "positions"."asset_class" IS NOT NULL),
	CONSTRAINT "positions_pending_without_class" CHECK ("positions"."mapping" <> 'pending' OR "positions"."asset_class" IS NULL),
	CONSTRAINT "positions_value_non_negative" CHECK ("positions"."value_cents" >= 0),
	CONSTRAINT "positions_average_price_positive" CHECK ("positions"."average_price_cents" IS NULL OR "positions"."average_price_cents" > 0),
	CONSTRAINT "positions_origin_values" CHECK ("positions"."origin" IN ('manual', 'csv', 'open_finance'))
);
--> statement-breakpoint
ALTER TABLE "positions" ADD CONSTRAINT "positions_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "positions_user_id_idx" ON "positions" USING btree ("user_id");