CREATE TABLE "monthly_returns" (
	"competence" text NOT NULL,
	"asset_class" text NOT NULL,
	"value" double precision NOT NULL,
	"source" text NOT NULL,
	CONSTRAINT "monthly_returns_competence_asset_class_pk" PRIMARY KEY("competence","asset_class"),
	CONSTRAINT "monthly_returns_competence_format" CHECK ("monthly_returns"."competence" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
);
