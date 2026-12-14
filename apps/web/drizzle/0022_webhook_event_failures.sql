ALTER TABLE "open_finance_webhook_events" DROP CONSTRAINT "open_finance_webhook_events_status_values";--> statement-breakpoint
ALTER TABLE "open_finance_webhook_events" ADD COLUMN "attempts" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "open_finance_webhook_events" ADD COLUMN "last_error" text;--> statement-breakpoint
CREATE INDEX "open_finance_webhook_events_received_at_idx" ON "open_finance_webhook_events" USING btree ("received_at");--> statement-breakpoint
ALTER TABLE "open_finance_webhook_events" ADD CONSTRAINT "open_finance_webhook_events_attempts_positive" CHECK ("open_finance_webhook_events"."attempts" >= 1);--> statement-breakpoint
ALTER TABLE "open_finance_webhook_events" ADD CONSTRAINT "open_finance_webhook_events_last_error_values" CHECK ("open_finance_webhook_events"."last_error" IN ('rate-limited', 'provider-error', 'item-not-found', 'item-rejected', 'sync-failed'));--> statement-breakpoint
ALTER TABLE "open_finance_webhook_events" ADD CONSTRAINT "open_finance_webhook_events_failed_has_error" CHECK (("open_finance_webhook_events"."status" = 'failed') = ("open_finance_webhook_events"."last_error" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "open_finance_webhook_events" ADD CONSTRAINT "open_finance_webhook_events_status_values" CHECK ("open_finance_webhook_events"."status" IN ('processing', 'processed', 'failed'));