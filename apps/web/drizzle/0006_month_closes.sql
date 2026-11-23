CREATE TABLE "month_closes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"competence" text NOT NULL,
	"methodology_version" text NOT NULL,
	"signal_state" text NOT NULL,
	"signal_last_change" date,
	"signal_change_pp" numeric(6, 2),
	"plan_type" text NOT NULL,
	"outside_calendar" boolean NOT NULL,
	"contribution_cents" bigint NOT NULL,
	"value_before_cents" bigint NOT NULL,
	"positions" jsonb NOT NULL,
	"computed_orders" jsonb NOT NULL,
	"executable_orders" jsonb NOT NULL,
	"min_order_cents" bigint NOT NULL,
	"round_lot_cents" bigint NOT NULL,
	"concluded_at" timestamp with time zone NOT NULL,
	"reopened_at" timestamp with time zone,
	CONSTRAINT "month_closes_competence_format" CHECK ("month_closes"."competence" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "month_closes_signal_state" CHECK ("month_closes"."signal_state" IN ('inside', 'outside')),
	CONSTRAINT "month_closes_plan_type" CHECK ("month_closes"."plan_type" IN ('contribution', 'rebalance')),
	CONSTRAINT "month_closes_contribution_non_negative" CHECK ("month_closes"."contribution_cents" >= 0),
	CONSTRAINT "month_closes_value_non_negative" CHECK ("month_closes"."value_before_cents" >= 0)
);
--> statement-breakpoint
ALTER TABLE "month_closes" ADD CONSTRAINT "month_closes_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "month_closes_active_idx" ON "month_closes" USING btree ("user_id","competence") WHERE "month_closes"."reopened_at" IS NULL;--> statement-breakpoint
CREATE INDEX "month_closes_user_id_idx" ON "month_closes" USING btree ("user_id");