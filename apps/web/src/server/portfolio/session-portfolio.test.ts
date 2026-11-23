import { describe, expect, it, vi } from "vitest";
import type { SelicSeries } from "@ankyra/core";

vi.mock("../../db/client", () => ({ getDb: () => ({}) }));
vi.mock("../positions/session-positions", () => ({
  loadSessionPositions: vi.fn(),
}));

import { buildPortfolio } from "./session-portfolio";

// Hoje: 15/11/2026 → fim = 2026-10, último dia 2026-10-31.
const NOW = new Date("2026-11-15T15:00:00Z");
const build = (series: SelicSeries, now = NOW) =>
  buildPortfolio({ positions: [], updatedAt: null, series, now });

describe("buildPortfolio: sinal dos juros (RN-04, RN-23)", () => {
  it("série vazia é indisponível, com os alvos-base", () => {
    const result = build([]);
    expect(result.signal).toBe("unavailable");
    expect(result.weights.CDI).toBeCloseTo(0.4, 12);
  });

  it("último ponto um dia antes do último dia de fim é indisponível", () => {
    expect(build([{ date: "2026-10-30", value: 14.5 }]).signal).toBe(
      "unavailable",
    );
  });

  it("último ponto no último dia de fim está disponível", () => {
    expect(build([{ date: "2026-10-31", value: 14.5 }]).signal).toBe("inside");
  });

  it("alta recente deixa o sinal fora e move o peso do Brasil para a Âncora", () => {
    const result = build([
      { date: "2026-09-01", value: 14.5 },
      { date: "2026-10-31", value: 14.75 },
    ]);
    expect(result.signal).toBe("outside");
    expect(result.weights.CDI).toBeCloseTo(0.6, 12);
    expect(result.weights.IBOV).toBe(0);
  });

  it("em janeiro, fim é dezembro do ano anterior", () => {
    const january = new Date("2027-01-10T15:00:00Z");
    expect(build([{ date: "2026-12-30", value: 14 }], january).signal).toBe(
      "unavailable",
    );
    expect(build([{ date: "2026-12-31", value: 14 }], january).signal).toBe(
      "inside",
    );
  });
});
