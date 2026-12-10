// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { PositionDto } from "../../../../server/contracts/positions";
import { OutsideStrategyList } from "./outside-strategy-list";

function position(overrides: Partial<PositionDto>): PositionDto {
  return {
    id: "00000000-0000-4000-8000-000000000001",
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
    updatedAt: "2026-11-22T15:00:00.000Z",
    ...overrides,
  };
}

describe("OutsideStrategyList (CA18, RF-12, RN-13)", () => {
  it("não aparece sem posição de classe nula", () => {
    render(<OutsideStrategyList positions={[position({})]} />);
    expect(
      screen.queryByRole("heading", { name: "Fora da estratégia" }),
    ).not.toBeInTheDocument();
  });

  it("lista as posições de classe nula com o motivo conforme o mapeamento e o valor", () => {
    render(
      <OutsideStrategyList
        positions={[
          position({}),
          position({
            id: "00000000-0000-4000-8000-000000000002",
            code: "CDB Banco Y",
            assetClass: null,
            mapping: "pending",
            valueCents: 50_000,
          }),
          position({
            id: "00000000-0000-4000-8000-000000000003",
            code: "XPTO11",
            assetClass: null,
            mapping: "manual",
            valueCents: 12_345,
          }),
        ]}
      />,
    );
    expect(
      screen.getByRole("heading", { name: "Fora da estratégia" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Sem classe pela regra")).toBeInTheDocument();
    expect(
      screen.getByText("Fora da estratégia, por você"),
    ).toBeInTheDocument();
    expect(screen.getByText("R$ 500,00")).toBeInTheDocument();
    expect(screen.getByText("R$ 123,45")).toBeInTheDocument();
    expect(screen.queryByText("BOVA11")).not.toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /Mapear/ })).toHaveLength(2);
  });

  it("com onMap, Mapear chama a função com o id; sem onMap, leva a /carteira/posicoes", async () => {
    const onMap = vi.fn();
    const outside = position({ assetClass: null, mapping: "pending" });
    const { unmount } = render(
      <OutsideStrategyList positions={[outside]} onMap={onMap} />,
    );
    await userEvent.setup().click(screen.getByRole("link", { name: /Mapear/ }));
    expect(onMap).toHaveBeenCalledWith(outside.id);
    unmount();
    render(<OutsideStrategyList positions={[outside]} />);
    expect(screen.getByRole("link", { name: /Mapear/ })).toHaveAttribute(
      "href",
      "/carteira/posicoes",
    );
  });
});
