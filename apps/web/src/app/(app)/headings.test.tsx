// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import LearnPage from "./aprender/page";
import PortfolioPage from "./carteira/page";
import EvolutionPage from "./evolucao/page";
import TodayPage from "./page";
import PlanPage from "./plano/page";
import SignalsPage from "./sinais/page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));
// A Carteira lê as posições da sessão no servidor.
vi.mock("../../server/positions/session-positions", () => ({
  loadSessionPositions: async () => ({ positions: [], updatedAt: null }),
}));

const PAGES = [
  ["Hoje", TodayPage],
  ["Carteira", PortfolioPage],
  ["Plano", PlanPage],
  ["Sinais", SignalsPage],
  ["Evolução", EvolutionPage],
  ["Aprender", LearnPage],
] as const;

describe("títulos das telas", () => {
  it.each(PAGES)(
    "%s tem um único h1, antes dos h2 das seções",
    async (_, Page) => {
      render(await Page());
      const headings = screen.getAllByRole("heading");
      expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
      expect(headings[0]?.tagName).toBe("H1");
      cleanup();
    },
  );

  it.each(PAGES)("%s não usa o traço do carregando", async (_, Page) => {
    const { container } = render(await Page());
    expect(container.textContent).not.toContain("—");
    cleanup();
  });
});
