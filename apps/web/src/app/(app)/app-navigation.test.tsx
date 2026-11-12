// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { activeHrefFor, AppNavigation } from "./app-navigation";

vi.mock("next/navigation", () => ({ usePathname: () => "/plano" }));

describe("navegação principal (CA1)", () => {
  it("tem os cinco itens e marca o da rota atual", () => {
    render(<AppNavigation />);
    expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual(
      ["Hoje", "Carteira", "Plano", "Sinais", "Aprender"],
    );
    expect(screen.getByRole("link", { name: "Plano" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("Hoje só fica ativo na própria raiz; Evolução não marca nenhum item", () => {
    expect(activeHrefFor("/")).toBe("/");
    expect(activeHrefFor("/carteira/posicoes")).toBe("/carteira");
    expect(activeHrefFor("/evolucao")).toBeUndefined();
    expect(activeHrefFor("/planos")).toBeUndefined();
  });
});
