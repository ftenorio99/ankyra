// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import LearnPage from "./aprender/page";
import PortfolioPage from "./carteira/page";
import EvolutionPage from "./evolucao/page";
import FinancesPage from "./financas/page";
import TodayPage from "./page";
import PlanPage from "./plano/page";
import SignalsPage from "./sinais/page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));
// A Carteira lê as posições da sessão no servidor.
vi.mock("../../server/positions/session-positions", () => ({
  loadSessionPositions: async () => ({ positions: [], updatedAt: null }),
}));
vi.mock("../../server/open-finance/session-connections", () => ({
  loadSessionConnections: async () => [],
}));
vi.mock("../../server/finances/session-finances", () => ({
  loadSessionFinances: async () => ({
    caixa: { totalCents: 0, syncedAt: null, stale: false, accounts: 0 },
    cartoes: { items: [] },
    emprestimos: {
      state: "unavailable",
      notice: "Empréstimos ainda não sincronizados nas conexões.",
      authorizationNeeded: false,
      syncedAt: null,
      totalOutstandingCents: 0,
      totalInstallmentCents: 0,
      incompleteCount: 0,
      items: [],
    },
    mes: { current: null, previous: null },
    obrigacoes: {
      considered: false,
      dueTotalCents: null,
      incomplete: false,
      outdated: false,
      items: [],
    },
    estado: {
      state: "incomplete",
      alerts: [],
      resources: {
        accounts: "no_connection",
        creditCards: "no_connection",
        loans: "no_connection",
        transactions: "no_connection",
      },
    },
  }),
}));
vi.mock("../../server/open-finance/session-investments", () => ({
  loadSessionInvestmentReviewSummary: async () => ({
    totalCount: 0,
    pendingCount: 0,
  }),
}));

// O Plano calcula as ordens no servidor com as posições e a Selic da sessão.
vi.mock("../../server/plan/session-plan", () => ({
  loadSessionPlan: async () => ({
    status: "ready",
    defaultContributionCents: 500_000,
    suggestion: null,
    simulation: {
      competence: "2026-11",
      planType: "contribution",
      ruleIndicatedType: "contribution",
      ruleReasons: [],
      outsideCalendar: false,
      signalState: "inside",
      contributionCents: 500_000,
      orders: [
        {
          assetClass: "CDI",
          block: "anchor",
          computedCents: 500_000,
          executableCents: 500_000,
          tax: null,
        },
      ],
      explanation: {
        aboveTarget: [],
        zeroedByMinimum: [],
        addedToAnchorCents: 0,
      },
      preferences: { minOrderCents: 10_000, roundLotCents: 1_000 },
      warnings: [],
      estimatedTaxCents: null,
    },
  }),
}));

// A Hoje monta os dados no servidor com as posições e a Selic da sessão.
vi.mock("../../server/today/session-today", () => ({
  loadSessionToday: async () => ({
    competence: "2026-11",
    end: "2026-10",
    completion: { key: "contribution", params: { contributionCents: 500_000 } },
    blockers: [],
    warnings: [],
    totalCents: 47_200_000,
    window: { month: 1, of: 36 },
    blocks: [
      { id: "anchor", currentWeight: 0.381, targetWeight: 0.4 },
      { id: "inflation", currentWeight: 0.25, targetWeight: 0.2 },
      { id: "brazil", currentWeight: 0.2, targetWeight: 0.2 },
      { id: "world", currentWeight: 0.2, targetWeight: 0.2 },
    ],
    signal: {
      state: "inside",
      lastChange: null,
      changePp: null,
      monthsSince: null,
    },
    selicLastDate: "2026-10-31",
    nextCopom: { start: "2026-12-08", end: "2026-12-09", inProgress: false },
    nextRebalancing: "2026-12",
    hasPositions: true,
  }),
}));

// A Sinais monta a vista no servidor, com as posições e a Selic da sessão.
vi.mock("../../server/signal/session-signal", () => ({
  loadSessionSignal: async () => ({
    status: "ready",
    end: "2026-10",
    recent: [],
    next: { start: "2026-12-08", end: "2026-12-09" },
    nextInProgress: false,
    state: {
      state: "inside",
      lastChange: null,
      changePp: null,
      monthsSince: null,
    },
    previousState: "inside",
    changeAfterClose: null,
    simulation: null,
    focus: null,
    thermometer: { usdBrl: null, ipca12m: null },
  }),
}));

// A Evolução monta a vista no servidor; sem mês fechado, só a frase.
vi.mock("../../server/evolution/session-evolution", () => ({
  loadSessionEvolution: async () => ({
    status: "ready",
    view: {
      window: { month: 1, of: 36, start: "2026-11", end: "2029-10" },
      through: null,
      points: [
        { month: "2026-10", theoretical: 100, cdi: 100, lci: 100, real: null },
      ],
    },
  }),
}));

// Aprender lê as lições e as marcas de leitura no servidor.
vi.mock("../../server/lessons/session-lessons", () => ({
  loadSessionLessons: async () => ({ lessons: [], readCount: 0, total: 8 }),
}));

const PAGES = [
  ["Hoje", TodayPage],
  ["Carteira", PortfolioPage],
  ["Plano", PlanPage],
  ["Sinais", SignalsPage],
  ["Evolução", EvolutionPage],
  ["Aprender", LearnPage],
  ["Finanças", FinancesPage],
] as const;

describe("títulos das telas", () => {
  it.each(PAGES)(
    "%s tem um único h1, antes dos h2 das seções",
    async (_, Page) => {
      render(await Page());
      const headings = screen.getAllByRole("heading");
      expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
      expect(headings[0]?.tagName).toBe("H1");
      cleanup();
    },
  );

  it.each(PAGES)("%s não usa o traço do carregando", async (_, Page) => {
    const { container } = render(await Page());
    expect(container.textContent).not.toContain("—");
    cleanup();
  });
});
