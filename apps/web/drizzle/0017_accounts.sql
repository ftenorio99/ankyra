CREATE TABLE "accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"connection_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"source_account_id" text NOT NULL,
	"kind" text NOT NULL,
	"subtype" text,
	"name" text NOT NULL,
	"balance_cents" bigint,
	"available_balance_cents" bigint,
	"credit_limit_cents" bigint,
	"balance_due_date" date,
	"currency_code" text,
	"observed_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "accounts_kind_values" CHECK ("accounts"."kind" IN ('deposit', 'credit_card')),
	CONSTRAINT "accounts_card_fields_only_on_cards" CHECK ("accounts"."kind" = 'credit_card' OR ("accounts"."credit_limit_cents" IS NULL AND "accounts"."balance_due_date" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "connections" ADD COLUMN "accounts_status" text;--> statement-breakpoint
ALTER TABLE "connections" ADD COLUMN "accounts_synced_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_connection_id_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."connections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "accounts_source_idx" ON "accounts" USING btree ("connection_id","source_account_id");--> statement-breakpoint
CREATE INDEX "accounts_user_id_idx" ON "accounts" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "connections" ADD CONSTRAINT "connections_accounts_status_values" CHECK ("connections"."accounts_status" IN ('ok', 'not_authorized', 'failed'));