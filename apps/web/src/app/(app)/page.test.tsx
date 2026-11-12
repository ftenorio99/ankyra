// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import TodayPage from "./page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));

describe("Hoje (CA8)", () => {
  it("mostra a estrutura de docs/ux e o rótulo de exemplo", () => {
    render(<TodayPage />);
    expect(screen.getByText("valores de exemplo")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Aplicar R$ 5.000. Nenhuma venda.",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Ver o plano do mês/ }),
    ).toHaveAttribute("href", "/plano");
    for (const label of [
      "Patrimônio na estratégia",
      "Blocos",
      "Sinal dos juros",
      "Datas",
    ]) {
      expect(screen.getByRole("heading", { name: label })).toBeInTheDocument();
    }
    expect(screen.getByText("R$ 472.000,00")).toBeInTheDocument();
    expect(screen.getByText("Mês 1 de 36")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Evolução/ })).toHaveAttribute(
      "href",
      "/evolucao",
    );
    expect(screen.getAllByRole("img")).toHaveLength(4);
    expect(screen.getByText("38,1% / 40,0%")).toBeInTheDocument();
    expect(screen.getByText("Brasil dentro.")).toBeInTheDocument();
    expect(screen.getByText("8 e 9 de dez 2026")).toBeInTheDocument();
  });
});
