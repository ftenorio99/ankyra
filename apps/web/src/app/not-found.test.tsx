// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import NotFound from "./not-found";

afterEach(cleanup);

describe("página 404", () => {
  it("mostra o texto em português e o link para o início", () => {
    render(<NotFound />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Página não encontrada." }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("O endereço não existe ou foi movido."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Voltar para o início" }),
    ).toHaveAttribute("href", "/");
  });

  it("não usa o texto padrão do Next em inglês", () => {
    render(<NotFound />);
    expect(screen.queryByText(/This page could not be found/)).toBeNull();
  });
});
