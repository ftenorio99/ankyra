import type { FocusSelicRow } from "@ankyra/market-data";
import { describe, expect, it } from "vitest";
import { copomCalendar } from "../today/copom-calendar";
import { upcomingFocusOutlook } from "./focus-outlook";

const SURVEY = "2026-12-04";

/** Reuniões R7/2026 a R8/2027, com a mediana identificando a posição. */
const MEETINGS = [
  "R7/2026",
  "R8/2026",
  "R1/2027",
  "R2/2027",
  "R3/2027",
  "R4/2027",
  "R5/2027",
  "R6/2027",
  "R7/2027",
  "R8/2027",
];

function rows(meetings: readonly string[] = MEETINGS): FocusSelicRow[] {
  return meetings.map((meeting) => ({
    surveyDate: SURVEY,
    meeting,
    median: `${MEETINGS.indexOf(meeting) + 10}.0000`,
  }));
}

function outlook(today: string, survey = rows()) {
  return upcomingFocusOutlook(survey, copomCalendar, today);
}

describe("upcomingFocusOutlook (SPEC-55)", () => {
  it("CA1: devolve a próxima reunião e a oitava à frente, contando a próxima como 1", () => {
    // Embaralhadas: a ordem das linhas do banco não importa.
    const result = outlook("2026-11-23", rows([...MEETINGS].reverse()));
    // Em 23/11 a R7/2026 (3 e 4 de nov) já terminou.
    expect(result?.surveyDate).toBe(SURVEY);
    expect(result?.next.meeting).toBe("R8/2026");
    expect(result?.eighthAhead?.meeting).toBe("R7/2027");
  });

  it("CA3: no último dia da reunião, ela ainda é a próxima", () => {
    const result = outlook("2026-12-09");
    expect(result?.next).toEqual({ meeting: "R8/2026", median: "11.0000" });
    expect(result?.eighthAhead?.meeting).toBe("R7/2027");
  });

  it("CA3: no dia seguinte, a próxima e a oitava avançam uma reunião", () => {
    const result = outlook("2026-12-10");
    expect(result?.next).toEqual({ meeting: "R1/2027", median: "12.0000" });
    expect(result?.eighthAhead).toEqual({
      meeting: "R8/2027",
      median: "19.0000",
    });
  });

  it("CA3: reunião que o calendário não tem continua na lista", () => {
    const survey: FocusSelicRow[] = [
      { surveyDate: SURVEY, meeting: "R1/2028", median: "9.0000" },
    ];
    expect(outlook("2027-12-09", survey)?.next.meeting).toBe("R1/2028");
  });

  it("CA4: sem pesquisa gravada, não há expectativa", () => {
    expect(outlook("2026-11-23", [])).toBeNull();
  });

  it("CA4: sem nenhuma reunião por vir na pesquisa, não há expectativa", () => {
    expect(outlook("2026-12-10", rows(["R7/2026", "R8/2026"]))).toBeNull();
  });

  it("CA4: com menos de oito reuniões por vir, só falta a de 12 meses", () => {
    const result = outlook("2026-12-10", rows(MEETINGS.slice(0, 9)));
    expect(result?.next.meeting).toBe("R1/2027");
    expect(result?.eighthAhead).toBeNull();
  });
});
