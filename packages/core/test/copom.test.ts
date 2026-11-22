import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  CopomCalendarError,
  NoUpcomingMeetingError,
  loadCopomCalendar,
  nextMeeting,
} from "../src/copom";

const configPath = resolve(__dirname, "../../../config/copom.json");

function realCalendar() {
  return loadCopomCalendar(JSON.parse(readFileSync(configPath, "utf-8")));
}

describe("loadCopomCalendar (CA3)", () => {
  it("carrega o config/copom.json real, com as reuniões de 2026 e de 2027", () => {
    const calendar = realCalendar();
    expect(calendar.meetings).toHaveLength(16);
    expect(calendar.meetings.at(-1)).toEqual({
      start: "2027-12-07",
      end: "2027-12-08",
    });
  });

  it("rejeita data fora do formato AAAA-MM-DD", () => {
    expect(() =>
      loadCopomCalendar({
        meetings: [{ start: "2027-1-26", end: "2027-01-27" }],
      }),
    ).toThrow(CopomCalendarError);
  });

  it("rejeita data que não existe no calendário", () => {
    expect(() =>
      loadCopomCalendar({
        meetings: [{ start: "2027-02-30", end: "2027-03-01" }],
      }),
    ).toThrow(CopomCalendarError);
  });

  it("rejeita end anterior a start", () => {
    expect(() =>
      loadCopomCalendar({
        meetings: [{ start: "2027-01-27", end: "2027-01-26" }],
      }),
    ).toThrow(CopomCalendarError);
  });

  it("rejeita reuniões fora de ordem", () => {
    expect(() =>
      loadCopomCalendar({
        meetings: [
          { start: "2027-03-16", end: "2027-03-17" },
          { start: "2027-01-26", end: "2027-01-27" },
        ],
      }),
    ).toThrow(CopomCalendarError);
  });

  it("rejeita reuniões sobrepostas", () => {
    expect(() =>
      loadCopomCalendar({
        meetings: [
          { start: "2027-01-26", end: "2027-01-27" },
          { start: "2027-01-27", end: "2027-01-28" },
        ],
      }),
    ).toThrow(CopomCalendarError);
  });

  it("rejeita lista vazia", () => {
    expect(() => loadCopomCalendar({ meetings: [] })).toThrow(
      CopomCalendarError,
    );
  });

  it("rejeita JSON que não tem a lista meetings", () => {
    expect(() => loadCopomCalendar({ pending: "x" })).toThrow(
      CopomCalendarError,
    );
    expect(() => loadCopomCalendar(null)).toThrow(CopomCalendarError);
  });
});

describe("nextMeeting (CA4)", () => {
  it("RN-06: com o calendário real e hoje em 2026-11-11, devolve 2026-12-08 a 2026-12-09", () => {
    expect(nextMeeting(realCalendar(), "2026-11-11")).toEqual({
      start: "2026-12-08",
      end: "2026-12-09",
    });
  });
});

describe("nextMeeting (CA5)", () => {
  const calendar = realCalendar();

  it("devolve a reunião em andamento quando hoje cai entre start e end", () => {
    expect(nextMeeting(calendar, "2026-12-08")).toEqual({
      start: "2026-12-08",
      end: "2026-12-09",
    });
  });

  it("devolve a reunião em andamento no último dia dela", () => {
    expect(nextMeeting(calendar, "2026-12-09")).toEqual({
      start: "2026-12-08",
      end: "2026-12-09",
    });
  });

  it("devolve a seguinte quando hoje é depois do end", () => {
    expect(nextMeeting(calendar, "2026-12-10")).toEqual({
      start: "2027-01-26",
      end: "2027-01-27",
    });
  });
});

describe("nextMeeting (CA6)", () => {
  it("depois da última reunião cadastrada lança erro tipado, sem data inventada", () => {
    expect(() => nextMeeting(realCalendar(), "2027-12-09")).toThrow(
      NoUpcomingMeetingError,
    );
  });

  it("rejeita uma data de hoje que não existe", () => {
    expect(() => nextMeeting(realCalendar(), "2027-02-30")).toThrow(RangeError);
  });
});
