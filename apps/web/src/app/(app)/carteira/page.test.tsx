// @vitest-environment jsdom
import type { SelicSeries } from "@ankyra/core";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  HealthDto,
  CashDto,
  FinancesDto,
} from "../../../server/contracts/finances";
import type { ConnectionDto } from "../../../server/contracts/open-finance";
import type {
  PositionDto,
  PositionsResponse,
} from "../../../server/contracts/positions";
import type * as SessionPortfolioModule from "../../../server/portfolio/session-portfolio";
import type { PortfolioRisk } from "../../../server/portfolio/session-portfolio";
import PortfolioPage from "./page";
import { deviationText } from "./portfolio-blocks";

const NO_HEALTH: HealthDto = {
  state: "incomplete",
  alerts: [],
  resources: {
    accounts: "no_connection",
    creditCards: "no_connection",
    loans: "no_connection",
    transactions: "no_connection",
  },
};
const loadSessionPositions = vi.fn<() => Promise<PositionsResponse>>();
vi.mock("../../../server/positions/session-positions", () => ({
  loadSessionPositions: () => loadSessionPositions(),
}));
const loadSessionConnections = vi.fn<() => Promise<ConnectionDto[]>>(
  async () => [],
);
vi.mock("../../../server/open-finance/session-connections", () => ({
  loadSessionConnections: () => loadSessionConnections(),
}));
const EMPTY_CASH: CashDto = {
  totalCents: 0,
  syncedAt: null,
  stale: false,
  accounts: 0,
};
// Sem cartões nem empréstimos conhecidos: a Carteira não lê estes blocos.
const NO_CARDS: Omit<FinancesDto, "caixa"> = {
  cartoes: { items: [] },
  emprestimos: {
    state: "unavailable",
    notice: null,
    authorizationNeeded: false,
    syncedAt: null,
    totalOutstandingCents: 0,
    totalInstallmentCents: 0,
    incompleteCount: 0,
    items: [],
  },
  mes: { current: null, previous: null },
  estado: NO_HEALTH,
  obrigacoes: {
    considered: false,
    dueTotalCents: null,
    incomplete: false,
    outdated: false,
    items: [],
  },
};
const loadSessionFinances = vi.fn<() => Promise<FinancesDto>>(async () => ({
  ...NO_CARDS,
  caixa: EMPTY_CASH,
}));
vi.mock("../../../server/finances/session-finances", () => ({
  loadSessionFinances: () => loadSessionFinances(),
}));
const loadSessionInvestmentReviewSummary = vi.fn<
  () => Promise<{ totalCount: number; pendingCount: number }>
>(async () => ({ totalCount: 0, pendingCount: 0 }));
vi.mock("../../../server/open-finance/session-investments", () => ({
  loadSessionInvestmentReviewSummary: () =>
    loadSessionInvestmentReviewSummary(),
}));
const readSelicSeries = vi.fn<() => Promise<SelicSeries>>();
vi.mock("../../../server/market-data/selic-target", () => ({
  readSelicSeries: () => readSelicSeries(),
}));
vi.mock("../../../server/market-data/monthly-returns", () => ({
  readMonthlyReturns: async () => [],
}));
vi.mock("../../../db/client", () => ({ getDb: () => ({}) }));
// `fakeRisk` troca só a divisão do risco, montada à mão pelo teste.
let fakeRisk: PortfolioRisk | null = null;
vi.mock(
  "../../../server/portfolio/session-portfolio",
  async (importOriginal) => {
    const actual = await importOriginal<typeof SessionPortfolioModule>();
    return {
      ...actual,
      loadSessionPortfolio: async () => {
        const portfolio = await actual.loadSessionPortfolio();
        return { ...portfolio, risk: fakeRisk ?? portfolio.risk };
      },
    };
  },
);

// Hoje: 22/11/2026 → fim = 2026-10 (último dia 2026-10-31).
const INSIDE_SERIES: SelicSeries = [{ date: "2026-10-31", value: 14.5 }];

let counter = 0;
function dto(overrides: Partial<PositionDto>): PositionDto {
  counter += 1;
  return {
    id: `00000000-0000-4000-8000-${String(counter).padStart(12, "0")}`,
    code: "BOVA11",
    description: "",
    assetClass: "IBOV",
    mapping: "automatic",
    valueCents: 100_000,
    averagePriceCents: null,
    quantity: null,
    quantitySource: null,
    averagePriceSource: null,
    origin: "manual",
    updatedAt: "2026-11-23T02:30:00.000Z",
    ...overrides,
  };
}

function setPositions(positions: PositionDto[]) {
  loadSessionPositions.mockResolvedValue({
    positions,
    updatedAt: positions.length > 0 ? "2026-11-23T02:30:00.000Z" : null,
  });
}

/** Carteira de exemplo dos vetores (R$ 472.000). */
const EXAMPLE = [
  dto({
    code: "LCI",
    description: "Letras de crédito",
    assetClass: "CDI",
    valueCents: 12_000_000,
  }),
  dto({ code: "Tesouro Selic", assetClass: "CDI", valueCents: 6_000_000 }),
  dto({ code: "B5P211", assetClass: "IMAB5", valueCents: 9_500_000 }),
  dto({ code: "BOVA11", assetClass: "IBOV", valueCents: 4_000_000 }),
  dto({ code: "IB5M11", assetClass: "IMAB5P", valueCents: 2_500_000 }),
  dto({ code: "IRFM11", assetClass: "IRFM", valueCents: 2_200_000 }),
  dto({ code: "WRLD11", assetClass: "GLOBAL", valueCents: 11_000_000 }),
];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-22T15:00:00Z"));
  setPositions([]);
  fakeRisk = null;
  readSelicSeries.mockResolvedValue(INSIDE_SERIES);
  loadSessionInvestmentReviewSummary.mockResolvedValue({
    totalCount: 0,
    pendingCount: 0,
  });
  loadSessionConnections.mockResolvedValue([]);
  loadSessionFinances.mockResolvedValue({ ...NO_CARDS, caixa: EMPTY_CASH });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("Carteira com posições (CA5)", () => {
  it("mostra total, linhas de desvio e, aberto, o papel e as posições; um bloco por vez", async () => {
    setPositions(EXAMPLE);
    render(await PortfolioPage());
    expect(
      screen.getByRole("heading", { level: 1, name: "Carteira" }),
    ).toBeInTheDocument();
    expect(screen.getByText("R$ 472.000,00")).toBeInTheDocument();
    expect(
      screen.getByText("4 blocos. Toque em um para ver os ativos."),
    ).toBeInTheDocument();
    expect(screen.getByText("38,1% · alvo 40% · −1,9 pp")).toBeInTheDocument();
    expect(screen.getByText("20,1% · alvo 20% · no alvo")).toBeInTheDocument();
    expect(screen.getByText("18,4% · alvo 20% · −1,6 pp")).toBeInTheDocument();
    expect(screen.getByText("23,3% · alvo 20% · +3,3 pp")).toBeInTheDocument();
    expect(screen.queryByText(/Sinal dos juros indisponível/)).toBeNull();
    expect(screen.queryByText("valores de exemplo")).toBeNull();

    expect(screen.getByText(/BOVA11/)).not.toBeVisible();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /Brasil/ }));
    expect(screen.getByText(/Ações e prefixados brasileiros/)).toBeVisible();
    expect(screen.getByText("BOVA11")).toBeVisible();
    expect(screen.getByText("R$ 40.000,00 · 8,5%")).toBeVisible();
    await user.click(screen.getByRole("button", { name: /Âncora/ }));
    expect(screen.getByText("LCI · Letras de crédito")).toBeVisible();
    expect(screen.getByText("R$ 120.000,00 · 25,4%")).toBeVisible();
    expect(screen.getByRole("button", { name: /Brasil/ })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });
});

describe("Carteira: texto do desvio (CA4, RN-11)", () => {
  it("RN-11: −0,49 pp é 'no alvo'; ±0,5 pp mostram o número", () => {
    expect(deviationText(-0.49, true)).toBe("no alvo");
    expect(deviationText(0.5, false)).toBe("+0,5 pp");
    expect(deviationText(-0.5, false)).toBe("−0,5 pp");
    expect(deviationText(-1.86, false)).toBe("−1,9 pp");
  });
});

describe("Carteira: sinal fora (CA6, RN-04, RN-05)", () => {
  it("Brasil com alvo 0% e a frase da regra; Âncora com 60%", async () => {
    setPositions(EXAMPLE);
    readSelicSeries.mockResolvedValue([
      { date: "2026-09-01", value: 14.5 },
      { date: "2026-10-31", value: 14.75 },
    ]);
    render(await PortfolioPage());
    expect(screen.getByText(/18,4% · alvo 0% ·/)).toBeInTheDocument();
    expect(
      screen.getByText("Fora pela regra dos juros. O valor fica na Âncora."),
    ).toBeInTheDocument();
    expect(screen.getByText(/38,1% · alvo 60% ·/)).toBeInTheDocument();
  });
});

describe("Carteira: sinal indisponível (CA7, RN-23)", () => {
  it.each([
    ["série vazia", [] as SelicSeries],
    ["último ponto antes do fim", [{ date: "2026-10-30", value: 14.5 }]],
  ])("%s: nota e alvos-base", async (_name, series) => {
    setPositions(EXAMPLE);
    readSelicSeries.mockResolvedValue(series);
    render(await PortfolioPage());
    expect(
      screen.getByText(/^Sinal dos juros indisponível\./),
    ).toBeInTheDocument();
    expect(screen.getByText(/38,1% · alvo 40% ·/)).toBeInTheDocument();
    expect(screen.getByText(/18,4% · alvo 20% ·/)).toBeInTheDocument();
  });

  it("último ponto no último dia de fim: sem nota", async () => {
    setPositions(EXAMPLE);
    render(await PortfolioPage());
    expect(screen.queryByText(/Sinal dos juros indisponível/)).toBeNull();
  });
});

describe("Carteira sem posições em classe (CA8)", () => {
  it("sem posição: R$ 0, chamada, blocos zerados e sem barras", async () => {
    render(await PortfolioPage());
    expect(screen.getAllByText("R$ 0,00")).toHaveLength(5);
    const start = screen.getByRole("link", {
      name: "Informe suas posições para começar",
    });
    expect(start).toHaveAttribute("href", "/carteira/posicoes");
    expect(start.textContent).toBe("Informe suas posições para começar →");
    expect(screen.queryByText(/· alvo/)).toBeNull();
    expect(screen.queryByRole("img", { name: /atual/ })).toBeNull();
    expect(
      screen.queryByRole("heading", { name: "Fora da estratégia" }),
    ).toBeNull();
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: /Mundo/ }));
    const notes = screen.getAllByText("Nenhum ativo neste bloco.");
    expect(notes).toHaveLength(4);
    expect(notes[3]).toBeVisible();
    expect(notes[0]).not.toBeVisible();
  });

  it("só fora da estratégia: o mesmo nos blocos e a seção visível", async () => {
    setPositions([
      dto({ code: "CDB Banco Y", assetClass: null, mapping: "pending" }),
    ]);
    render(await PortfolioPage());
    expect(screen.getAllByText("R$ 0,00")).toHaveLength(5);
    expect(screen.queryByText(/· alvo/)).toBeNull();
    expect(
      screen.getByRole("heading", { name: "Fora da estratégia" }),
    ).toBeInTheDocument();
  });
});

function currentRisk(
  shares: { anchorInflation: number; brazil: number; world: number },
  volatility = 0.053,
): PortfolioRisk {
  return {
    kind: "current",
    from: "2012-01",
    to: "2026-10",
    breakdown: {
      classShares: {
        CDI: shares.anchorInflation,
        IMAB5: 0,
        IBOV: shares.brazil,
        IMAB5P: 0,
        IRFM: 0,
        GLOBAL: shares.world,
      },
      shares,
      contributions: {
        anchorInflation: shares.anchorInflation * volatility,
        brazil: shares.brazil * volatility,
        world: shares.world * volatility,
      },
      volatility,
    },
  };
}

const NO_POSITIONS_TEXT =
  "Informe suas posições para ver a divisão com os pesos da sua carteira.";
const NO_RETURNS_TEXT =
  "Faltam retornos mensais desde jan 2012 para calcular com os pesos da sua carteira.";
const REFERENCE_NOTE = "Valores de referência da v1, com os pesos-alvo.";
const CONCENTRATION = /mais de 70% do risco/;
const CONTRIBUTION_NOTE =
  "Os percentuais são contribuições para a oscilação da carteira; valores negativos reduzem o risco.";

const bar = (label: string, value: string) =>
  screen.getByRole("img", {
    name: `${label}: ${value} de contribuição para a oscilação`,
  });

describe("Carteira: risco com os pesos atuais (CA9, RN-19)", () => {
  it("RN-19: mostra a frase, as partes, a volatilidade e a nota da janela", async () => {
    setPositions([dto({ code: "BOVA11" })]);
    fakeRisk = currentRisk({
      anchorInflation: 0.022,
      brazil: 0.6,
      world: 0.378,
    });
    render(await PortfolioPage());
    expect(
      screen.getByText(
        "Com os pesos atuais da sua carteira, de onde vem a oscilação.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(CONTRIBUTION_NOTE)).toBeInTheDocument();
    expect(bar("Âncora e Inflação", "2,20%")).toBeInTheDocument();
    expect(bar("Brasil", "60%")).toBeInTheDocument();
    expect(bar("Mundo", "37,80%")).toBeInTheDocument();
    expect(screen.getByText("5,30% a.a.")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Calculado com os pesos atuais e os retornos mensais de jan 2012 a out 2026.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Valores de referência da v1/)).toBeNull();
    expect(screen.queryByText(/^Com os pesos-alvo/)).toBeNull();
  });
});

describe("Carteira: risco de referência (CA10, RN-19)", () => {
  it.each([
    ["sem posição", [] as PositionDto[], NO_POSITIONS_TEXT],
    [
      "só fora da estratégia",
      [dto({ code: "Cripto", assetClass: null, mapping: "manual" })],
      NO_POSITIONS_TEXT,
    ],
    ["com posição e sem retornos", [dto({ code: "BOVA11" })], NO_RETURNS_TEXT],
  ])(
    "RN-19: %s mostra os valores da v1 e o motivo",
    async (_name, positions, reason) => {
      setPositions(positions);
      render(await PortfolioPage());
      expect(
        screen.getByRole("heading", { name: "De onde vem o risco" }),
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          "Com os pesos-alvo, de onde vem a oscilação da carteira.",
        ),
      ).toBeInTheDocument();
      expect(screen.getByText(CONTRIBUTION_NOTE)).toBeInTheDocument();
      expect(bar("Âncora e Inflação", "6%")).toBeInTheDocument();
      expect(bar("Brasil", "43%")).toBeInTheDocument();
      expect(bar("Mundo", "51%")).toBeInTheDocument();
      const referenceShares = ["Âncora e Inflação", "Brasil", "Mundo"].map(
        (label) => {
          const img = screen.getByRole("img", {
            name: new RegExp(`^${label}: .+ de contribuição para a oscilação$`),
          });
          const match = /: (.+) de contribuição para a oscilação$/.exec(
            img.getAttribute("aria-label") ?? "",
          );
          return Number((match?.[1] ?? "").replace("%", "").replace(",", "."));
        },
      );
      expect(referenceShares.reduce((total, share) => total + share, 0)).toBe(
        100,
      );
      expect(screen.getByText("3,7% a.a.")).toBeInTheDocument();
      const note = screen.getByText(REFERENCE_NOTE);
      expect(note.nextElementSibling).toHaveTextContent(reason);
      expect(screen.queryByText(CONCENTRATION)).toBeNull();
    },
  );
});

describe("Carteira: formato das partes (CA11, RN-19)", () => {
  const width = (element: HTMLElement) =>
    (element.firstElementChild as HTMLElement).style.width;

  it("RN-19: o que arredonda para 0,00 mostra 0%, sem sinal", async () => {
    fakeRisk = currentRisk({
      anchorInflation: -0.00004,
      brazil: 0.00004,
      world: 0.99996,
    });
    render(await PortfolioPage());
    expect(bar("Âncora e Inflação", "0%")).toBeInTheDocument();
    expect(bar("Brasil", "0%")).toBeInTheDocument();
    expect(screen.queryByText("−0%")).toBeNull();
  });

  it("RN-19: parte negativa tem barra vazia; acima de 100%, barra cheia", async () => {
    fakeRisk = currentRisk({
      anchorInflation: -0.013,
      brazil: -0.007,
      world: 1.02,
    });
    render(await PortfolioPage());
    expect(width(bar("Âncora e Inflação", "−1,30%"))).toBe("0%");
    expect(width(bar("Mundo", "102%"))).toBe("100%");
    expect(screen.getByText("−1,30%")).toBeInTheDocument();
  });

  it("RN-19: as partes com os pesos-alvo, com duas casas, somam entre 99,99% e 100,01%", async () => {
    fakeRisk = currentRisk({
      anchorInflation: 0.05619,
      brazil: 0.42456,
      world: 0.51925,
    });
    render(await PortfolioPage());
    const shares = ["Âncora e Inflação", "Brasil", "Mundo"].map((label) => {
      const img = screen.getByRole("img", {
        name: new RegExp(`^${label}: `),
      });
      const match = /: (.+) de contribuição para a oscilação$/.exec(
        img.getAttribute("aria-label") ?? "",
      );
      const text = match?.[1] ?? "";
      return Number(text.replace("%", "").replace(",", "."));
    });
    const sum = shares.reduce((total, share) => total + share, 0);
    expect(sum).toBeGreaterThanOrEqual(99.99);
    expect(sum).toBeLessThanOrEqual(100.01);
  });
});

describe("Carteira: aviso de 70% com os pesos atuais (CA12, RN-19)", () => {
  it("RN-19: Brasil com 70,04% avisa, e a linha mostra 70,04%", async () => {
    fakeRisk = currentRisk({
      anchorInflation: 0.1,
      brazil: 0.7004,
      world: 0.1996,
    });
    render(await PortfolioPage());
    expect(bar("Brasil", "70,04%")).toBeInTheDocument();
    expect(screen.getByText(CONCENTRATION)).toBeInTheDocument();
  });

  it.each([
    ["Mundo com 70% exatos", { anchorInflation: 0.1, brazil: 0.2, world: 0.7 }],
    ["Brasil com 69%", { anchorInflation: 0.1, brazil: 0.69, world: 0.21 }],
  ])("RN-19: %s não avisa", async (_name, shares) => {
    fakeRisk = currentRisk(shares);
    render(await PortfolioPage());
    expect(screen.queryByText(CONCENTRATION)).toBeNull();
  });
});

describe("Carteira: fora da estratégia (CA11, RF-12)", () => {
  it("lista a posição sem classe, com Mapear para o editor", async () => {
    setPositions([
      dto({ code: "CDB Banco Y", assetClass: null, mapping: "pending" }),
      dto({ code: "Cripto", assetClass: null, mapping: "manual" }),
      dto({ code: "BOVA11" }),
    ]);
    render(await PortfolioPage());
    const section = screen
      .getByRole("heading", { name: "Fora da estratégia" })
      .closest("section")!;
    expect(within(section).getByText("CDB Banco Y")).toBeInTheDocument();
    expect(
      within(section).getByText("Sem classe pela regra"),
    ).toBeInTheDocument();
    expect(
      within(section).getByText("Fora da estratégia, por você"),
    ).toBeInTheDocument();
    for (const link of within(section).getAllByRole("link", {
      name: /Mapear/,
    })) {
      expect(link).toHaveAttribute("href", "/carteira/posicoes");
    }
  });

  it("sem posição de classe nula, a seção não existe", async () => {
    setPositions([dto({ code: "BOVA11" })]);
    render(await PortfolioPage());
    expect(
      screen.queryByRole("heading", { name: "Fora da estratégia" }),
    ).toBeNull();
  });
});

describe("Carteira: sem dados de exemplo (CA12)", () => {
  it("não mostra o rótulo de exemplo nem os valores fictícios", async () => {
    render(await PortfolioPage());
    expect(screen.queryByText("valores de exemplo")).toBeNull();
    expect(screen.queryByText("R$ 472.000,00")).toBeNull();
  });
});

describe("Carteira: seção Posições com dados reais (CA19)", () => {
  it("mostra a data da última atualização e o link Atualizar posições", async () => {
    setPositions([dto({ code: "BOVA11" })]);
    render(await PortfolioPage());
    expect(
      screen.getByText("Última atualização: 22 de nov 2026."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Atualizar posições/ }),
    ).toHaveAttribute("href", "/carteira/posicoes");
  });

  it("SPEC-118 CA15: link Finanças na seção Posições, sempre visível", async () => {
    render(await PortfolioPage());
    const section = screen
      .getByRole("heading", { name: "Posições" })
      .closest("section")!;
    const links = Array.from(section.querySelectorAll("a"));
    expect(links.at(-1)?.getAttribute("href")).toBe("/financas");
    expect(links.at(-1)?.textContent).toContain("Finanças");
  });

  it("sem posição mostra Nenhuma posição informada e o link Informar posições", async () => {
    render(await PortfolioPage());
    expect(screen.getByText("Nenhuma posição informada.")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Informar posições/ }),
    ).toHaveAttribute("href", "/carteira/posicoes");
    expect(screen.queryByText(/Última atualização/)).not.toBeInTheDocument();
  });
});

describe("Carteira: link 'por quê?' (SPEC-81 CA6)", () => {
  it.each([
    ["sem posições", [] as PositionDto[]],
    ["com posições", EXAMPLE],
  ])("%s: aponta para a lição", async (_name, positions) => {
    setPositions(positions);
    render(await PortfolioPage());
    const link = screen.getByRole("link", { name: /^Por quê\?/ });
    expect(link).toHaveAccessibleName("Por quê? A Carteira Âncora");
    expect(link).toHaveAttribute("href", "/aprender/06-a-carteira-ancora");
  });
});

describe("Carteira: atalho de revisão de mapeamento (SPEC-84 CA5)", () => {
  it("com pendências mostra o contador no link para /carteira/mapeamento", async () => {
    loadSessionInvestmentReviewSummary.mockResolvedValue({
      totalCount: 3,
      pendingCount: 2,
    });
    render(await PortfolioPage());
    const link = screen.getByRole("link", {
      name: "Revisar mapeamento (2 pendentes)",
    });
    expect(link).toHaveAttribute("href", "/carteira/mapeamento");
  });

  it("sem pendências mas com investimentos mostra Revisar mapeamento", async () => {
    loadSessionInvestmentReviewSummary.mockResolvedValue({
      totalCount: 2,
      pendingCount: 0,
    });
    render(await PortfolioPage());
    const link = screen.getByRole("link", { name: "Revisar mapeamento" });
    expect(link).toHaveAttribute("href", "/carteira/mapeamento");
  });

  it("sem investimentos sincronizados não exibe o atalho", async () => {
    render(await PortfolioPage());
    expect(
      screen.queryByRole("link", { name: /Revisar mapeamento/ }),
    ).toBeNull();
  });
});

describe("Carteira: caixa disponível (SPEC-113 CA14)", () => {
  const CONNECTION: ConnectionDto = {
    id: "c1",
    itemId: "11111111-1111-4111-8111-111111111111",
    connectorName: "Banco",
    status: "UPDATED",
    executionStatus: "SUCCESS",
    imported: true,
    lastAcquired: true,
    lastRejected: 0,
    lastSyncedAt: "2026-11-21T15:00:00.000Z",
    accountsStatus: "ok",
    accountsSyncedAt: "2026-11-21T15:00:00.000Z",
    creditCardsStatus: null,
    creditCardsSyncedAt: null,
    loansStatus: null,
    loansSyncedAt: null,
    transactionsStatus: null,
    transactionsSyncedAt: null,
  };

  it("RN-26: com contas mostra o total e a data DD/MM", async () => {
    loadSessionConnections.mockResolvedValue([CONNECTION]);
    loadSessionFinances.mockResolvedValue({
      ...NO_CARDS,
      caixa: {
        totalCents: 130_000,
        syncedAt: "2026-11-21T15:00:00.000Z",
        stale: false,
        accounts: 2,
      },
    });
    render(await PortfolioPage());
    expect(
      screen.getByText(
        "Caixa disponível: R$ 1.300,00 · sincronizado em 21/11.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Saldo antigo/)).toBeNull();
  });

  it("RN-26: saldo com mais de 7 dias mostra a data e o aviso de antigo", async () => {
    loadSessionConnections.mockResolvedValue([CONNECTION]);
    loadSessionFinances.mockResolvedValue({
      ...NO_CARDS,
      caixa: {
        totalCents: 130_000,
        syncedAt: "2026-11-12T15:00:00.000Z",
        stale: true,
        accounts: 2,
      },
    });
    render(await PortfolioPage());
    expect(
      screen.getByText(
        "Caixa disponível: R$ 1.300,00 · sincronizado em 12/11. Saldo antigo (há mais de 7 dias).",
      ),
    ).toBeInTheDocument();
  });

  it("sem conta de depósito sincronizada mostra a frase própria", async () => {
    loadSessionConnections.mockResolvedValue([CONNECTION]);
    render(await PortfolioPage());
    expect(
      screen.getByText(
        "Caixa disponível: nenhuma conta de depósito sincronizada.",
      ),
    ).toBeInTheDocument();
  });

  it("sem conexão a linha não aparece", async () => {
    render(await PortfolioPage());
    expect(screen.queryByText(/Caixa disponível/)).toBeNull();
  });
});
