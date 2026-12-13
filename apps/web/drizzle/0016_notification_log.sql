CREATE TABLE "notification_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"key" text NOT NULL,
	"sent_at" timestamp with time zone NOT NULL,
	CONSTRAINT "notification_log_kind_values" CHECK ("notification_log"."kind" IN ('plan-available', 'selic-change'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "notification_log_kind_key_idx" ON "notification_log" USING btree ("kind","key");