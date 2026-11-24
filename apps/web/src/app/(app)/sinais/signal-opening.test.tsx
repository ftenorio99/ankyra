// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SignalOpening } from "./signal-opening";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));

const VIEW = {
  status: "ready",
  end: "2026-10",
  recent: [],
  next: { start: "2026-12-08", end: "2026-12-09" },
  nextInProgress: false,
  state: {
    state: "inside",
    lastChange: "2026-09-17",
    changePp: -0.25,
    monthsSince: 1,
  },
  previousState: "inside",
  changeAfterClose: null,
  simulation: {
    meeting: { start: "2026-12-08", end: "2026-12-09" },
    date: "2026-12-10",
    changePp: 0.25,
    outsideFrom: "2026-12",
    outsideTo: "2027-02",
    returnsIn: "2027-03",
    amountToAnchorCents: 1_000_000,
  },
} as const;

describe("abertura da tela Sinais (SPEC-49, CA12, CA13)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("CA13: a simulação troca a abertura e o botão volta ao sinal real, sem requisição", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    render(<SignalOpening view={VIEW as never} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Nada a fazer. O bloco Brasil fica.",
    );

    fireEvent.click(
      screen.getByRole("button", { name: "E se o Copom subir em dezembro?" }),
    );
    expect(screen.getByText("Simulação")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Brasil fora de dezembro de 2026 a fevereiro de 2027.",
    );
    expect(
      screen.getByText(
        "Iriam R$ 10.000,00 do bloco Brasil para a Âncora, pelos valores atuais das suas posições.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText("É uma simulação. Nada foi gravado."),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Voltar ao sinal atual" }),
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Nada a fazer. O bloco Brasil fica.",
    );
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("CA13: sem posições, a simulação leva a cadastrá-las, sem valor", () => {
    render(
      <SignalOpening
        view={
          {
            ...VIEW,
            simulation: { ...VIEW.simulation, amountToAnchorCents: null },
          } as never
        }
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "E se o Copom subir em dezembro?" }),
    );
    expect(
      screen.getByRole("link", {
        name: /Informe suas posições para ver quanto iria para a Âncora/,
      }),
    ).toHaveAttribute("href", "/carteira/posicoes");
  });

  it("CA13: sem valor no bloco Brasil, a simulação diz que não há o que mover", () => {
    render(
      <SignalOpening
        view={
          {
            ...VIEW,
            simulation: { ...VIEW.simulation, amountToAnchorCents: 0 },
          } as never
        }
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "E se o Copom subir em dezembro?" }),
    );
    expect(
      screen.getByText("Hoje não há valor no bloco Brasil para mover."),
    ).toBeInTheDocument();
  });
});
