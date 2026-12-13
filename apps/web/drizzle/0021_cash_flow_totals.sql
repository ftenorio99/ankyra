CREATE TABLE "cash_flow_totals" (
	"account_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"competence" text NOT NULL,
	"inflow_cents" bigint NOT NULL,
	"outflow_cents" bigint NOT NULL,
	"posted_count" integer DEFAULT 0 NOT NULL,
	"uncategorized_count" integer DEFAULT 0 NOT NULL,
	"observed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "cash_flow_totals_account_id_competence_pk" PRIMARY KEY("account_id","competence"),
	CONSTRAINT "cash_flow_totals_competence_format" CHECK ("cash_flow_totals"."competence" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "cash_flow_totals_non_negative" CHECK ("cash_flow_totals"."inflow_cents" >= 0 AND "cash_flow_totals"."outflow_cents" >= 0),
	CONSTRAINT "cash_flow_totals_counts" CHECK ("cash_flow_totals"."uncategorized_count" >= 0 AND "cash_flow_totals"."uncategorized_count" <= "cash_flow_totals"."posted_count")
);
--> statement-breakpoint
ALTER TABLE "connections" ADD COLUMN "transactions_status" text;--> statement-breakpoint
ALTER TABLE "connections" ADD COLUMN "transactions_synced_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "cash_flow_totals" ADD CONSTRAINT "cash_flow_totals_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_flow_totals" ADD CONSTRAINT "cash_flow_totals_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cash_flow_totals_user_id_idx" ON "cash_flow_totals" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "connections" ADD CONSTRAINT "connections_transactions_status_values" CHECK ("connections"."transactions_status" IN ('ok', 'not_authorized', 'failed'));