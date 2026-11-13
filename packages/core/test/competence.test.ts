import { describe, expect, it } from "vitest";
import {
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
