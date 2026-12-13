ALTER TABLE "accounts" ADD COLUMN "bill_total_cents" bigint;--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "bill_paid_cents" bigint;--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "bill_due_date" date;--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "bill_closing_date" date;--> statement-breakpoint
ALTER TABLE "connections" ADD COLUMN "credit_cards_status" text;--> statement-breakpoint
ALTER TABLE "connections" ADD COLUMN "credit_cards_synced_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_bill_only_on_cards" CHECK ("accounts"."kind" = 'credit_card' OR ("accounts"."bill_total_cents" IS NULL AND "accounts"."bill_paid_cents" IS NULL AND "accounts"."bill_due_date" IS NULL AND "accounts"."bill_closing_date" IS NULL));--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_bill_needs_due_date" CHECK ("accounts"."bill_due_date" IS NOT NULL OR ("accounts"."bill_total_cents" IS NULL AND "accounts"."bill_paid_cents" IS NULL AND "accounts"."bill_closing_date" IS NULL));--> statement-breakpoint
ALTER TABLE "connections" ADD CONSTRAINT "connections_credit_cards_status_values" CHECK ("connections"."credit_cards_status" IN ('ok', 'not_authorized', 'failed'));