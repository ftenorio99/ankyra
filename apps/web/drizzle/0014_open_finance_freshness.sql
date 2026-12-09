CREATE TABLE "open_finance_webhook_events" (
	"event_id" uuid PRIMARY KEY NOT NULL,
	"event" text NOT NULL,
	"item_id" uuid NOT NULL,
	"status" text NOT NULL,
	"claim_token" uuid NOT NULL,
	"claimed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone,
	CONSTRAINT "open_finance_webhook_events_status_values" CHECK ("open_finance_webhook_events"."status" IN ('processing', 'processed'))
);
--> statement-breakpoint
ALTER TABLE "connections" ADD COLUMN "last_synced_at" timestamp with time zone;