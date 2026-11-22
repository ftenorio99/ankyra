CREATE TABLE "source_freshness" (
	"source" text PRIMARY KEY NOT NULL,
	"last_success_at" timestamp with time zone,
	"last_attempt_at" timestamp with time zone,
	"covers_until" date,
	"error" text
);
