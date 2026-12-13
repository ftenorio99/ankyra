import { describe, expect, it } from "vitest";
import {
  addDays,
  addMonths,
  competenceFromDate,
  isCivilDate,
  lastDay,
  monthOfYear,
  monthsSince,
  parseCompetence,
} from "../src";

describe("RN-03: competência AAAA-MM", () => {
  describe("addMonths (CA6)", () => {
    it.each([
      ["2026-12", 1, "2027-01"],
      ["2026-01", -1, "2025-12"],
      ["2026-05", 0, "2026-05"],
      ["2026-11", 24, "2028-11"],
      ["2026-03", -15, "2024-12"],
    ])("%s + %i = %s", (competence, months, expected) => {
      expect(addMonths(competence, months)).toBe(expected);
    });

    it("RN-03: o alvo é o mês seguinte ao fim", () => {
      expect(addMonths("2026-10", 1)).toBe("2026-11");
    });

    it.each([0.5, Number.NaN, Number.POSITIVE_INFINITY])(
      "recusa %s meses",
      (months) => {
        expect(() => addMonths("2026-01", months)).toThrow(RangeError);
      },
    );

    it("recusa resultado fora dos anos 1000 a 9999", () => {
      expect(() => addMonths("9999-12", 1)).toThrow(RangeError);
      expect(() => addMonths("1000-01", -1)).toThrow(RangeError);
    });
  });

  describe("monthsSince (CA7)", () => {
    it("RN-03: 2025-09 menos 2025-06 dá 3", () => {
      expect(monthsSince("2025-09", "2025-06")).toBe(3);
    });

    it("mesmo mês dá 0", () => {
      expect(monthsSince("2025-09", "2025-09")).toBe(0);
    });

    it("ordem invertida dá negativo", () => {
      expect(monthsSince("2025-06", "2025-09")).toBe(-3);
    });

    it("atravessa a virada do ano", () => {
      expect(monthsSince("2027-02", "2026-11")).toBe(3);
    });
  });

  describe("lastDay (CA8)", () => {
    it.each([
      ["2028-02", "2028-02-29"],
      ["2026-02", "2026-02-28"],
      ["2000-02", "2000-02-29"],
      ["2100-02", "2100-02-28"],
      ["2026-04", "2026-04-30"],
      ["2026-12", "2026-12-31"],
    ])("RN-03: último dia de %s é %s", (competence, expected) => {
      expect(lastDay(competence)).toBe(expected);
    });
  });

  describe("parseCompetence, competenceFromDate e monthOfYear (CA9)", () => {
    it.each([
      "2026-13",
      "2026-1",
      "26-01",
      "2026-00",
      "0999-12",
      "2026-11-01",
      "",
    ])("recusa a competência %j", (value) => {
      expect(() => parseCompetence(value)).toThrow(RangeError);
    });

    it("aceita competência válida", () => {
      expect(parseCompetence("2026-11")).toBe("2026-11");
    });

    it.each([
      "2026-02-30",
      "2026-02-29",
      "2026-13-01",
      "2026-11-31",
      "2026-11",
      "2026-1-01",
    ])("recusa a data %j", (value) => {
      expect(isCivilDate(value)).toBe(false);
      expect(() => competenceFromDate(value)).toThrow(RangeError);
    });

    it("tira a competência da data civil", () => {
      expect(competenceFromDate("2026-11-30")).toBe("2026-11");
      expect(competenceFromDate("2028-02-29")).toBe("2028-02");
    });

    it("devolve o mês do ano", () => {
      expect(monthOfYear("2026-11")).toBe(11);
      expect(monthOfYear("2027-01")).toBe(1);
    });
  });
});

describe("RN-28: addDays, aritmética de data civil (CA3)", () => {
  it("RN-28: soma dias dentro do mês e atravessa mês e ano", () => {
    expect(addDays("2026-12-13", 0)).toBe("2026-12-13");
    expect(addDays("2026-12-13", 30)).toBe("2027-01-12");
    expect(addDays("2026-12-13", 31)).toBe("2027-01-13");
    expect(addDays("2026-12-31", 30)).toBe("2027-01-30");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-01-31", 1)).toBe("2026-02-01");
  });

  it("RN-28: respeita anos bissextos", () => {
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2028-02-29", 1)).toBe("2028-03-01");
    expect(addDays("2027-02-28", 1)).toBe("2027-03-01");
    expect(addDays("2100-02-28", 1)).toBe("2100-03-01");
    expect(addDays("2000-02-28", 1)).toBe("2000-02-29");
    expect(addDays("2028-02-15", 30)).toBe("2028-03-16");
    expect(addDays("2027-02-15", 30)).toBe("2027-03-17");
  });

  it("subtrai dias com valor negativo", () => {
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
    expect(addDays("2028-03-01", -1)).toBe("2028-02-29");
  });

  it("um ano inteiro de dias volta à mesma data", () => {
    expect(addDays("2026-03-10", 365)).toBe("2027-03-10");
    expect(addDays("2027-03-10", 366)).toBe("2028-03-10");
  });

  it.each([
    ["2026-02-30", 1],
    ["2026-12-13", 1.5],
    ["2026-12-13", Number.NaN],
    ["13/12/2026", 1],
    ["9999-12-31", 1],
  ])("recusa %j + %j", (date, days) => {
    expect(() => addDays(date, days)).toThrow(RangeError);
  });
});
