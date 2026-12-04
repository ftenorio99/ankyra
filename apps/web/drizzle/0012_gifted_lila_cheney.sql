ALTER TABLE "connections" ADD COLUMN "last_acquired" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "connections" ADD COLUMN "last_rejected" integer DEFAULT 0 NOT NULL;