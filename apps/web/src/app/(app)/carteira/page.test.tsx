// @vitest-environment jsdom
import type { SelicSeries } from "@ankyra/core";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  PositionDto,
  PositionsResponse,
} from "../../../server/contracts/positions";
import PortfolioPage from "./page";
import { deviationText } from "./portfolio-blocks";

const loadSessionPositions = vi.fn<() => Promise<PositionsResponse>>();
vi.mock("../../../server/positions/session-positions", () => ({
  loadSessionPositions: () => loadSessionPositions(),
}));
const readSelicSeries = vi.fn<() => Promise<SelicSeries>>();
vi.mock("../../../server/market-data/selic-target", () => ({
  readSelicSeries: () => readSelicSeries(),
}));
vi.mock("../../../db/client", () => ({ getDb: () => ({}) }));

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
  readSelicSeries.mockResolvedValue(INSIDE_SERIES);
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
    expect(
      screen.getByRole("link", {
        name: "Informe suas posições para começar →",
      }),
    ).toHaveAttribute("href", "/carteira/posicoes");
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

describe("Carteira: risco (CA9, RN-19)", () => {
  it("mostra os valores de referência da v1, sem o aviso de 70%", async () => {
    render(await PortfolioPage());
    expect(
      screen.getByRole("heading", { name: "De onde vem o risco" }),
    ).toBeInTheDocument();
    for (const [label, value] of [
      ["Âncora e Inflação", "6%"],
      ["Brasil", "43%"],
      ["Mundo", "52%"],
    ]) {
      expect(
        screen.getByRole("img", { name: `${label}: ${value} do risco` }),
      ).toBeInTheDocument();
    }
    expect(screen.getByText("3,7% a.a.")).toBeInTheDocument();
    expect(
      screen.getByText("Valores de referência da v1, com os pesos-alvo."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/mais de 70% do risco/)).toBeNull();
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

  it("sem posição mostra Nenhuma posição informada e o link Informar posições", async () => {
    render(await PortfolioPage());
    expect(screen.getByText("Nenhuma posição informada.")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Informar posições/ }),
    ).toHaveAttribute("href", "/carteira/posicoes");
    expect(screen.queryByText(/Última atualização/)).not.toBeInTheDocument();
  });
});
