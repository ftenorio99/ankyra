import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadSessionEvolution } from "./session-evolution";

// Sessão e leituras simuladas: o que se testa é o carregador da tela.
const state = vi.hoisted(() => ({
  userId: "evolution-user" as string | null,
  rows: [] as unknown[],
  listActiveValues: undefined as unknown,
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect ${path}`);
  },
}));
vi.mock("../auth/session", () => ({
  readSessionUserId: async () => state.userId,
}));
vi.mock("../../db/client", () => ({ getDb: () => ({}) }));
vi.mock("../market-data/monthly-returns", () => ({
  readMonthlyReturns: async () => state.rows,
}));
vi.mock("../market-data/selic-target", () => ({
  readSelicSeries: async () => [{ date: "2026-01-01", value: 15 }],
}));
vi.mock("../plan/month-close-repository", () => ({
  createMonthCloseRepository: () => ({
    listActiveValues: state.listActiveValues,
  }),
}));

const NOW = new Date("2027-01-15T15:00:00Z");
const WINDOW = { month: 3, of: 36, start: "2026-11", end: "2029-10" };
const CLASSES = ["CDI", "IMAB5", "IBOV", "IMAB5P", "IRFM", "GLOBAL"];

const month = (competence: string) =>
  CLASSES.map((assetClass) => ({ competence, assetClass, value: 0.01 }));

beforeEach(() => {
  state.userId = "evolution-user";
  state.rows = [];
  state.listActiveValues = vi.fn(async () => []);
});

describe("loadSessionEvolution (SPEC-54)", () => {
  it("RN-18: devolve a vista pronta com a janela de `now` e os fechamentos da sessão", async () => {
    const evolution = await loadSessionEvolution(NOW);
    expect(evolution).toMatchObject({
      status: "ready",
      view: { window: WINDOW, through: null },
    });
    expect(state.listActiveValues).toHaveBeenCalledWith(
      "evolution-user",
      "2026-11",
    );
  });

  it("CA10: mês faltando no meio da série vira `incomplete`, com a janela de `now`", async () => {
    state.rows = [...month("2026-11"), ...month("2027-01")];
    // Janeiro fechado para o relógio, com dezembro faltando no meio.
    const evolution = await loadSessionEvolution(
      new Date("2027-02-15T15:00:00Z"),
    );
    expect(evolution).toEqual({
      status: "incomplete",
      window: { ...WINDOW, month: 4 },
    });
  });

  it("outro erro sobe para a tela de erro", async () => {
    state.listActiveValues = vi.fn(async () => {
      throw new Error("banco fora");
    });
    await expect(loadSessionEvolution(NOW)).rejects.toThrow("banco fora");
  });

  it("sem sessão, vai para /entrar sem ler os fechamentos", async () => {
    state.userId = null;
    await expect(loadSessionEvolution(NOW)).rejects.toThrow("redirect /entrar");
    expect(state.listActiveValues).not.toHaveBeenCalled();
  });
});
