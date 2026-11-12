// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import SignalsPage from "./page";

describe("Sinais (CA8)", () => {
  it("mostra a conclusão, a regra em três passos, a Selic recente e o mercado, com o rótulo de exemplo", () => {
    render(<SignalsPage />);
    expect(screen.getByText("valores de exemplo")).toBeInTheDocument();
    // O nome acessível junta as partes sem o espaço do <span>; o texto visível é o que importa.
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Nada a fazer. O bloco Brasil fica.",
    );
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    for (const label of [
      "A regra",
      "Selic recente",
      "O que o mercado espera",
    ]) {
      expect(screen.getByRole("heading", { name: label })).toBeInTheDocument();
    }
    expect(screen.getByText(/É só um termômetro\./)).toBeInTheDocument();
  });
});
