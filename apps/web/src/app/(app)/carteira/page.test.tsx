// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import PortfolioPage from "./page";

describe("Carteira (CA8)", () => {
  it("mostra total, quatro blocos expansíveis, risco e posições, com o rótulo de exemplo", async () => {
    render(<PortfolioPage />);
    expect(screen.getByText("valores de exemplo")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "Carteira" }),
    ).toBeInTheDocument();
    expect(screen.getByText("R$ 472.000,00")).toBeInTheDocument();
    expect(
      screen.getByText("4 blocos. Toque em um para ver os ativos."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("38,1% · alvo 40,0% · −1,9 pp"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("23,3% · alvo 20,0% · +3,3 pp"),
    ).toBeInTheDocument();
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
    expect(
      screen.getByRole("button", { name: "Atualizar posições" }),
    ).toBeDisabled();
  });
});
