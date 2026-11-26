CREATE TABLE "market_indicators" (
	"competence" text NOT NULL,
	"indicator" text NOT NULL,
	"value" numeric(10, 4) NOT NULL,
	"source" text NOT NULL,
	CONSTRAINT "market_indicators_competence_indicator_pk" PRIMARY KEY("competence","indicator"),
	CONSTRAINT "market_indicators_competence_format" CHECK ("market_indicators"."competence" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
);
