// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import PlanPage from "./page";

describe("Plano (CA8)", () => {
  it("mostra campo e modo somente leitura, as ordens e a conferência, com o rótulo de exemplo", () => {
    render(<PlanPage />);
    expect(screen.getByText("valores de exemplo")).toBeInTheDocument();
    const input = screen.getByLabelText("Quanto você vai aplicar?");
    expect(input).toHaveValue("5.000,00");
    expect(input).toHaveAttribute("readonly");
    expect(screen.getByRole("radio", { name: "Só aportar" })).toBeChecked();
    expect(
      screen.getByRole("radio", { name: "Rebalancear tudo" }),
    ).toBeDisabled();
    expect(screen.getByText("LCI/LCA ou Tesouro Selic")).toBeInTheDocument();
    expect(screen.getByText("R$ 2.690,00")).toBeInTheDocument();
    expect(screen.getByText("R$ 1.860,00")).toBeInTheDocument();
    expect(screen.getByText("R$ 450,00")).toBeInTheDocument();
    expect(screen.getAllByRole("checkbox")).toHaveLength(3);
    expect(
      screen.getByRole("button", { name: "Concluir o mês" }),
    ).toBeDisabled();
    expect(
      screen.getByText(/O app não envia ordens\. Execute na sua corretora/),
    ).toBeInTheDocument();
  });
});
