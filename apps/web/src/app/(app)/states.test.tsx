// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import ScreenError from "./error";
import Loading from "./loading";

describe("estados genéricos (CA10)", () => {
  it("carregando mantém a estrutura com traços no lugar dos números", () => {
    const { container } = render(<Loading />);
    expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(5);
    expect(container.textContent).not.toMatch(/\d/);
  });

  it("erro mostra a frase e 'Tentar de novo', que chama retry, sem detalhe técnico", async () => {
    const retry = vi.fn();
    render(
      <ScreenError
        error={new Error("connection refused: postgres://usuario:segredo@db")}
        retry={retry}
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Não foi possível abrir esta tela.",
    );
    expect(screen.getByRole("alert")).not.toHaveTextContent(
      /postgres|Error|segredo/,
    );
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
