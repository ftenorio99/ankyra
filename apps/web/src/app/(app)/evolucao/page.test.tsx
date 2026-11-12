// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import EvolutionPage from "./page";

describe("Evolução (CA8)", () => {
  it("mostra o mês da janela em texto, sem gráfico, e volta para Hoje", () => {
    const { container } = render(<EvolutionPage />);
    expect(screen.getByText("valores de exemplo")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Mês 1 de 36. Julgamento em nov 2029.",
    );
    expect(screen.getByRole("link", { name: /Hoje/ })).toHaveAttribute(
      "href",
      "/",
    );
    for (const label of [
      "O que os testes mostraram",
      "Nos piores momentos do teste",
      "Combinado da v1",
    ]) {
      expect(screen.getByRole("heading", { name: label })).toBeInTheDocument();
    }
    expect(
      screen.getByText(
        /Resultados de testes históricos\. O que vale é o acompanhamento/,
      ),
    ).toBeInTheDocument();
    expect(container.querySelector("svg, canvas")).toBeNull();
  });
});
