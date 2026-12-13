ALTER TABLE "connections" ADD COLUMN "credit_cards_status" text;--> statement-breakpoint
ALTER TABLE "connections" ADD COLUMN "credit_cards_synced_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "connections" ADD CONSTRAINT "connections_credit_cards_status_values" CHECK ("connections"."credit_cards_status" IN ('ok', 'not_authorized', 'failed'));