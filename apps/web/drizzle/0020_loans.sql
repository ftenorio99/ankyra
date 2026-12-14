CREATE TABLE "loans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"connection_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"source_loan_id" text NOT NULL,
	"product_name" text NOT NULL,
	"outstanding_balance_cents" bigint,
	"installment_cents" bigint,
	"interest_rate" numeric,
	"next_due_date" date,
	"maturity_date" date,
	"currency_code" text,
	"observed_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "loans_non_negative_values" CHECK (("loans"."outstanding_balance_cents" IS NULL OR "loans"."outstanding_balance_cents" >= 0) AND ("loans"."installment_cents" IS NULL OR "loans"."installment_cents" >= 0) AND ("loans"."interest_rate" IS NULL OR "loans"."interest_rate" >= 0))
);
--> statement-breakpoint
ALTER TABLE "connections" ADD COLUMN "loans_status" text;--> statement-breakpoint
ALTER TABLE "connections" ADD COLUMN "loans_synced_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "loans" ADD CONSTRAINT "loans_connection_id_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."connections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loans" ADD CONSTRAINT "loans_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "loans_source_idx" ON "loans" USING btree ("connection_id","source_loan_id");--> statement-breakpoint
CREATE INDEX "loans_user_id_idx" ON "loans" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "connections" ADD CONSTRAINT "connections_loans_status_values" CHECK ("connections"."loans_status" IN ('ok', 'not_authorized', 'failed'));