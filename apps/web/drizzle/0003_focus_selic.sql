CREATE TABLE "focus_selic" (
	"survey_date" date NOT NULL,
	"meeting" text NOT NULL,
	"median" numeric(8, 4) NOT NULL,
	CONSTRAINT "focus_selic_survey_date_meeting_pk" PRIMARY KEY("survey_date","meeting")
);
