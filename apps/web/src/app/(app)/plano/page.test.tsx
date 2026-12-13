// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanSimulation } from "../../../server/contracts/plan";
import type { SessionPlan } from "../../../server/plan/session-plan";
import PlanPage from "./page";

const loadSessionPlan = vi.hoisted(() => vi.fn());
const navigation = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: navigation.refresh }),
}));
vi.mock("../../../server/plan/session-plan", () => ({ loadSessionPlan }));

const SIMULATION: PlanSimulation = {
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
  explanation: { aboveTarget: [], zeroedByMinimum: [], addedToAnchorCents: 0 },
  preferences: { minOrderCents: 10_000, roundLotCents: 1_000 },
  warnings: [],
  estimatedTaxCents: null,
};

async function renderPage(plan: SessionPlan) {
  loadSessionPlan.mockResolvedValue(plan);
  render(await PlanPage());
}

beforeEach(() => loadSessionPlan.mockReset());

describe("Plano", () => {
  it("abre com o aporte padrão e as ordens do primeiro cálculo, sem dados de exemplo", async () => {
    await renderPage({
      status: "ready",
      simulation: SIMULATION,
      defaultContributionCents: 800_000,
      suggestion: null,
    });
    expect(screen.getByLabelText("Quanto você vai aplicar?")).toHaveValue(
      "8.000,00",
    );
    expect(screen.getByRole("radio", { name: "Só aportar" })).toBeChecked();
    expect(screen.getByText("LCI/LCA ou Tesouro Selic")).toBeInTheDocument();
    expect(screen.queryByText("valores de exemplo")).not.toBeInTheDocument();
    // SPEC-47: a seção "Antes de concluir" aparece com as três caixas desmarcadas.
    expect(screen.getByText("Antes de concluir")).toBeInTheDocument();
    expect(screen.getAllByRole("checkbox")).toHaveLength(3);
    expect(
      screen.getByRole("button", { name: "Concluir o mês" }),
    ).toBeDisabled();
  });

  it("RN-14: mostra os avisos de posições antigas e pendentes sem esconder o plano", async () => {
    await renderPage({
      status: "ready",
      simulation: {
        ...SIMULATION,
        warnings: ["stale-positions", "pending-positions"],
      },
      defaultContributionCents: 500_000,
      suggestion: null,
    });
    expect(
      screen.getByText(
        /Suas posições foram atualizadas há mais de 7 dias\. Confira antes de enviar as ordens\./,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Atualizar posições" }),
    ).toHaveAttribute("href", "/carteira/posicoes");
    expect(
      screen.getByText("Há posições sem classe. Elas ficam fora do cálculo."),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText("Quanto você vai aplicar?"),
    ).toBeInTheDocument();
  });

  it("RN-23: sem posições, mostra a frase e o link, sem campo, seletor nem ordens", async () => {
    await renderPage({
      status: "blocked",
      blockers: ["no-positions", "stale-selic"],
      end: "2026-10",
    });
    expect(
      screen.getByRole("heading", { level: 1, name: "Plano do mês" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Nenhuma posição informada.")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Informe suas posições para começar" }),
    ).toHaveAttribute("href", "/carteira/posicoes");
    expect(
      screen.queryByLabelText("Quanto você vai aplicar?"),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(screen.queryByText("Ordens")).not.toBeInTheDocument();
    expect(
      screen.queryByText(/Os juros estão desatualizados/),
    ).not.toBeInTheDocument();
  });

  it("RN-23: com a Selic desatualizada, mostra o mês de fim por extenso, sem campo nem ordens", async () => {
    await renderPage({
      status: "blocked",
      blockers: ["stale-selic"],
      end: "2026-10",
    });
    expect(
      screen.getByText(
        "Os juros estão desatualizados. O plano volta quando a série da Selic cobrir outubro de 2026.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByLabelText("Quanto você vai aplicar?"),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(screen.queryByText("Ordens")).not.toBeInTheDocument();
  });
});

describe("Plano: aporte sugerido pelo saldo (SPEC-114)", () => {
  it("CA14: sem conexão (suggestion null), nenhuma linha nova", async () => {
    await renderPage({
      status: "ready",
      simulation: SIMULATION,
      defaultContributionCents: 500_000,
      suggestion: null,
    });
    expect(screen.queryByText(/Sugerido pelo saldo/)).not.toBeInTheDocument();
    expect(
      screen.queryByText(/Sem sugestão pelo saldo/),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Usar/ }),
    ).not.toBeInTheDocument();
  });

  it("CA11/CA12: com sugestão, mostra a linha e o campo continua com o aporte padrão", async () => {
    await renderPage({
      status: "ready",
      simulation: SIMULATION,
      defaultContributionCents: 500_000,
      suggestion: {
        status: "available",
        suggestedCents: 600_000,
        availableCashCents: 800_000,
        reserveCents: 200_000,
        dueObligationsCents: null,
        obligationsConsidered: false,
        obligationsIncomplete: false,
        syncedAt: new Date().toISOString(),
      },
    });
    expect(
      screen.getByText(/^Sugerido pelo saldo: R\$ 6\.000/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Usar R$ 6.000 como aporte" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Quanto você vai aplicar?")).toHaveValue(
      "5.000,00",
    );
  });
});

describe("Plano: link 'por quê?' (SPEC-81 CA4)", () => {
  it.each<[string, SessionPlan]>([
    [
      "simulação",
      {
        status: "ready",
        simulation: SIMULATION,
        defaultContributionCents: 500_000,
        suggestion: null,
      },
    ],
    [
      "bloqueado sem posições",
      { status: "blocked", blockers: ["no-positions"], end: "2026-10" },
    ],
    [
      "bloqueado com juros desatualizados",
      { status: "blocked", blockers: ["stale-selic"], end: "2026-10" },
    ],
  ])("%s: aponta para a lição, depois do histórico", async (_, plan) => {
    await renderPage(plan);
    const link = screen.getByRole("link", { name: /^Por quê\?/ });
    expect(link).toHaveAccessibleName("Por quê? Operando a carteira");
    expect(link).toHaveAttribute("href", "/aprender/07-operando-a-carteira");
    expect(
      screen
        .getByRole("link", { name: "Meses concluídos →" })
        .compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});
