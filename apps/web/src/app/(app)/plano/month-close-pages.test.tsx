// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MonthClose } from "../../../server/contracts/month-close";
import type { SessionPlan } from "../../../server/plan/session-plan";
import HistoryPage from "./historico/page";
import PlanPage from "./page";
import { formatDateBR } from "./plan-text";

const navigation = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: navigation.refresh }),
}));

const loadSessionPlan = vi.hoisted(() => vi.fn());
const loadSessionMonthCloses = vi.hoisted(() => vi.fn());
vi.mock("../../../server/plan/session-plan", () => ({
  loadSessionPlan,
  loadSessionMonthCloses,
}));

const zeros = { CDI: 0, IMAB5: 0, IBOV: 0, IMAB5P: 0, IRFM: 0, GLOBAL: 0 };

function close(overrides: Partial<MonthClose> = {}): MonthClose {
  return {
    id: "close-1",
    competence: "2026-11",
    methodologyVersion: "v1",
    signal: { state: "inside", lastChange: null, changePp: null },
    planType: "contribution",
    outsideCalendar: false,
    contributionCents: 500_000,
    valueBeforeCents: 47_200_000,
    positions: { items: [], byClass: { ...zeros, CDI: 18_000_000 } },
    computedOrders: { ...zeros, CDI: 260_241 },
    executableOrders: { ...zeros, CDI: 269_000, IBOV: -186_000 },
    preferences: { minOrderCents: 10_000, roundLotCents: 1_000 },
    concludedAt: "2026-12-01T01:30:00.000Z",
    reopenedAt: null,
    ...overrides,
  };
}

beforeEach(() => {
  loadSessionPlan.mockReset();
  loadSessionMonthCloses.mockReset();
});

describe("Plano com fechamento ativo (CA15)", () => {
  it("mostra o fechamento somente leitura, sem campo, seletor nem caixas, com o botão de reabrir", async () => {
    loadSessionPlan.mockResolvedValue({
      status: "closed",
      close: close(),
    } satisfies SessionPlan);
    render(await PlanPage());

    expect(screen.getByText("Mês concluído.")).toBeInTheDocument();
    expect(
      screen.getByText("novembro de 2026 concluído em 30/11/2026."),
    ).toBeInTheDocument();
    expect(screen.getByText("Modo: Só aportar")).toBeInTheDocument();
    expect(
      screen.getByText("Sinal dos juros: Brasil dentro."),
    ).toBeInTheDocument();
    expect(screen.getByText("Aporte: R$ 5.000,00")).toBeInTheDocument();
    expect(
      screen.getByText("Carteira antes do aporte: R$ 472.000,00"),
    ).toBeInTheDocument();
    expect(screen.getByText("LCI/LCA ou Tesouro Selic")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Reabrir o mês" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(
      screen.queryByLabelText("Quanto você vai aplicar?"),
    ).not.toBeInTheDocument();
    const history = screen.getByRole("link", { name: "Meses concluídos" });
    expect(history).toHaveAttribute("href", "/plano/historico");
    expect(history.textContent).toBe("Meses concluídos →");
  });

  it("CA15: marca 'fora da regra' e mostra 'Nenhuma ordem neste mês.' quando não há ordem executável", async () => {
    loadSessionPlan.mockResolvedValue({
      status: "closed",
      close: close({
        planType: "rebalance",
        outsideCalendar: true,
        executableOrders: zeros,
      }),
    } satisfies SessionPlan);
    render(await PlanPage());
    expect(
      screen.getByText("Modo: Rebalancear tudo · fora da regra"),
    ).toBeInTheDocument();
    expect(screen.getByText("Nenhuma ordem neste mês.")).toBeInTheDocument();
  });

  it("CA15: o fechamento vale mesmo com posições ausentes hoje (o bloqueio não aparece)", async () => {
    loadSessionPlan.mockResolvedValue({
      status: "closed",
      close: close(),
    } satisfies SessionPlan);
    render(await PlanPage());
    expect(
      screen.queryByText("Nenhuma posição informada."),
    ).not.toBeInTheDocument();
  });
});

describe("Plano concluído: link 'por quê?' (SPEC-81 CA4)", () => {
  it("mês concluído: aponta para a lição, depois do histórico", async () => {
    loadSessionPlan.mockResolvedValue({
      status: "closed",
      close: close(),
    } satisfies SessionPlan);
    render(await PlanPage());
    const link = screen.getByRole("link", { name: /^Por quê\?/ });
    expect(link).toHaveAccessibleName("Por quê? Operando a carteira");
    expect(link).toHaveAttribute("href", "/aprender/07-operando-a-carteira");
    expect(
      screen
        .getByRole("link", { name: "Meses concluídos" })
        .compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});

describe("Link do histórico nos estados do plano (CA17)", () => {
  it("estado bloqueado tem o link para o histórico", async () => {
    loadSessionPlan.mockResolvedValue({
      status: "blocked",
      blockers: ["stale-selic"],
      end: "2026-10",
    } satisfies SessionPlan);
    render(await PlanPage());
    expect(
      screen.getByRole("link", { name: "Meses concluídos" }),
    ).toHaveAttribute("href", "/plano/historico");
  });

  it("estado de simulação tem o link para o histórico", async () => {
    loadSessionPlan.mockResolvedValue({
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
        orders: [],
        explanation: {
          aboveTarget: [],
          zeroedByMinimum: [],
          addedToAnchorCents: 0,
        },
        preferences: { minOrderCents: 10_000, roundLotCents: 1_000 },
        warnings: [],
        estimatedTaxCents: null,
      },
    } satisfies SessionPlan);
    render(await PlanPage());
    expect(
      screen.getByRole("link", { name: "Meses concluídos" }),
    ).toHaveAttribute("href", "/plano/historico");
  });
});

describe("Histórico (CA17)", () => {
  it("lista os fechamentos na ordem recebida, com modo, aporte e data de reabertura", async () => {
    loadSessionMonthCloses.mockResolvedValue({
      closes: [
        close({
          id: "b",
          competence: "2026-11",
          reopenedAt: "2026-11-25T12:00:00.000Z",
        }),
        close({
          id: "a",
          competence: "2026-10",
          planType: "rebalance",
          contributionCents: 1_000_000,
        }),
      ],
    });
    const { container } = render(await HistoryPage());
    // SPEC-81 CA7: o histórico não tem link "por quê?".
    expect(screen.queryByRole("link", { name: /^Por quê\?/ })).toBeNull();

    const rows = container.querySelectorAll("details");
    expect(rows).toHaveLength(2);
    expect(
      within(rows[0] as HTMLElement).getByText(
        /novembro de 2026 · Só aportar · R\$ 5\.000,00/,
      ),
    ).toBeInTheDocument();
    expect(
      within(rows[0] as HTMLElement).getByText(/Reaberto em 25\/11\/2026/),
    ).toBeInTheDocument();
    expect(
      within(rows[1] as HTMLElement).getByText(
        /outubro de 2026 · Rebalancear tudo · R\$ 10\.000,00/,
      ),
    ).toBeInTheDocument();
    expect(
      within(rows[1] as HTMLElement).queryByText(/Reaberto em/),
    ).not.toBeInTheDocument();
  });

  it("CA17: a linha aberta mostra o bloco somente leitura, sem botão de reabrir", async () => {
    loadSessionMonthCloses.mockResolvedValue({ closes: [close()] });
    const { container } = render(await HistoryPage());
    const details = container.querySelector("details") as HTMLElement;
    expect(within(details).getByText("Mês concluído.")).toBeInTheDocument();
    expect(
      within(details).getByText("Aporte: R$ 5.000,00"),
    ).toBeInTheDocument();
    expect(
      within(details).queryByRole("button", { name: "Reabrir o mês" }),
    ).not.toBeInTheDocument();
  });

  it("CA17: sem fechamentos mostra a frase e o link para o plano", async () => {
    loadSessionMonthCloses.mockResolvedValue({ closes: [] });
    render(await HistoryPage());
    expect(screen.queryByRole("link", { name: /^Por quê\?/ })).toBeNull();
    expect(screen.getByText("Nenhum mês concluído ainda.")).toBeInTheDocument();
    const goPlan = screen.getByRole("link", { name: "Ir para o plano" });
    expect(goPlan).toHaveAttribute("href", "/plano");
    expect(goPlan.textContent).toBe("Ir para o plano →");
    const back = screen.getByRole("link", { name: "← Plano do mês" });
    expect(back).toHaveAttribute("href", "/plano");
    expect(back.textContent).toBe("← Plano do mês");
  });
});

describe("Datas em São Paulo (CA18)", () => {
  it("CA18: um instante de 01/12 às 01:30 UTC aparece como 30/11 no fuso de São Paulo", () => {
    expect(formatDateBR("2026-12-01T01:30:00Z")).toBe("30/11/2026");
  });
});
