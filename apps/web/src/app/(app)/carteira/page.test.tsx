// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PositionsResponse } from "../../../server/contracts/positions";
import PortfolioPage from "./page";

const loadSessionPositions = vi.fn<() => Promise<PositionsResponse>>();
vi.mock("../../../server/positions/session-positions", () => ({
  loadSessionPositions: () => loadSessionPositions(),
}));

beforeEach(() => {
  loadSessionPositions.mockResolvedValue({ positions: [], updatedAt: null });
});

describe("Carteira (CA8)", () => {
  it("mostra total, quatro blocos expansíveis, risco e posições, com o rótulo de exemplo", async () => {
    render(await PortfolioPage());
    expect(screen.getByText("valores de exemplo")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "Carteira" }),
    ).toBeInTheDocument();
    expect(screen.getByText("R$ 472.000,00")).toBeInTheDocument();
    expect(
      screen.getByText("4 blocos. Toque em um para ver os ativos."),
    ).toBeInTheDocument();
    expect(screen.getByText("38,1% · alvo 40% · −1,9 pp")).toBeInTheDocument();
    expect(screen.getByText("23,3% · alvo 20% · +3,3 pp")).toBeInTheDocument();
    for (const label of ["De onde vem o risco", "Posições"]) {
      expect(screen.getByRole("heading", { name: label })).toBeInTheDocument();
    }
    expect(screen.getByText(/BOVA11/)).not.toBeVisible();
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: /Brasil/ }));
    expect(screen.getByText(/BOVA11/)).toBeVisible();
    // Um bloco aberto por vez: abrir Mundo fecha Brasil.
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: /Mundo/ }));
    expect(screen.getByText(/WRLD11/)).toBeVisible();
    expect(screen.getByText(/BOVA11/)).not.toBeVisible();
    expect(screen.getByRole("button", { name: /Brasil/ })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });
});

describe("Carteira: seção Posições com dados reais (CA19)", () => {
  it("mostra a data da última atualização e o link Atualizar posições", async () => {
    loadSessionPositions.mockResolvedValue({
      positions: [
        {
          id: "00000000-0000-4000-8000-000000000001",
          code: "BOVA11",
          description: "",
          assetClass: "IBOV",
          mapping: "automatic",
          valueCents: 100_000,
          averagePriceCents: null,
          origin: "manual",
          updatedAt: "2026-11-23T02:30:00.000Z",
        },
      ],
      // 23h30 de 22/11 em São Paulo.
      updatedAt: "2026-11-23T02:30:00.000Z",
    });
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
