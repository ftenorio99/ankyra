import { describe, expect, it } from "vitest";
import type { MonthClose } from "../contracts/month-close";
import { csvText, formatCents, monthClosesToCsv } from "./month-close-csv";

const ZEROS = { CDI: 0, IMAB5: 0, IBOV: 0, IMAB5P: 0, IRFM: 0, GLOBAL: 0 };

function close(overrides: Partial<MonthClose> = {}): MonthClose {
  return {
    id: "c1",
    competence: "2026-11",
    methodologyVersion: "v1",
    signal: { state: "inside", lastChange: null, changePp: null },
    planType: "contribution",
    outsideCalendar: false,
    contributionCents: 500_050,
    valueBeforeCents: 100_000,
    positions: { items: [], byClass: ZEROS },
    computedOrders: { ...ZEROS, IBOV: 123_456 },
    executableOrders: { ...ZEROS, IBOV: 123_000 },
    preferences: { minOrderCents: 10_000, roundLotCents: 1_000 },
    concludedAt: "2026-11-23T12:00:00.000Z",
    reopenedAt: null,
    ...overrides,
  };
}

describe("monthClosesToCsv", () => {
  it("CA3: uma linha por fechamento, com `;`, BOM e reais com vírgula", () => {
    const csv = monthClosesToCsv([
      close(),
      close({ competence: "2026-10", reopenedAt: "2026-11-24T10:00:00.000Z" }),
    ]);
    expect(csv.startsWith("﻿competencia;versao_metodologia;")).toBe(true);
    const lines = csv.trimEnd().split("\r\n");
    expect(lines).toHaveLength(3);
    const first = lines[1]!.split(";");
    expect(first.slice(0, 6)).toEqual([
      "2026-11",
      "v1",
      "inside",
      "contribution",
      "5000,50",
      "1000,00",
    ]);
    expect(first).toContain("1234,56");
    expect(first).toContain("1230,00");
    expect(first.at(-2)).toBe("2026-11-23T12:00:00.000Z");
    expect(first.at(-1)).toBe("");
    expect(lines[2]!.endsWith("2026-11-24T10:00:00.000Z")).toBe(true);
    expect(lines[0]!.split(";")).toHaveLength(first.length);
  });

  it("CA4: sem fechamentos, só o cabeçalho", () => {
    const lines = monthClosesToCsv([]).trimEnd().split("\r\n");
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("reaberto_em");
  });

  it("CA5: neutraliza fórmula e escapa aspas, `;` e quebras de linha", () => {
    for (const lead of ["=", "+", "-", "@"]) {
      expect(csvText(`${lead}1`)).toBe(`'${lead}1`);
    }
    expect(csvText('a"b;c')).toBe('"a""b;c"');
    expect(csvText("a\nb")).toBe('"a\nb"');
    expect(csvText("=A;B")).toBe(`"'=A;B"`);
    const csv = monthClosesToCsv([close({ methodologyVersion: "=1+1" })]);
    expect(csv).toContain(";'=1+1;");
  });

  it("formata centavos sem float", () => {
    expect(formatCents(0)).toBe("0,00");
    expect(formatCents(5)).toBe("0,05");
    expect(formatCents(-150)).toBe("-1,50");
  });
});
