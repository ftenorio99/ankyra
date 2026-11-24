// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import SignalsPage from "./page";

// A tela Sinais monta a vista no servidor, com as posições e a Selic da sessão.
const session = vi.hoisted(() => ({ view: null as unknown }));
vi.mock("../../../server/signal/session-signal", () => ({
  loadSessionSignal: async () => session.view,
}));

const READY = {
  status: "ready",
  end: "2026-10",
  recent: [
    {
      meeting: { start: "2026-08-04", end: "2026-08-05" },
      decision: { kind: "hold", value: 14.5 },
    },
  ],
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
};

async function renderWith(view: unknown) {
  session.view = view;
  render(await SignalsPage());
}

describe("Sinais (SPEC-49, CA4, CA14)", () => {
  it("CA14: mostra a conclusão real, a regra em três passos e o mercado, sem dados de exemplo", async () => {
    await renderWith(READY);
    expect(screen.queryByText("valores de exemplo")).toBeNull();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Nada a fazer. O bloco Brasil fica.",
    );
    expect(
      screen.getByText("Reunião de 4 e 5 de ago 2026"),
    ).toBeInTheDocument();
    expect(screen.getByText(/É só um termômetro\./)).toBeInTheDocument();
    for (const label of [
      "A regra",
      "Selic recente",
      "O que o mercado espera",
    ]) {
      expect(screen.getByRole("heading", { name: label })).toBeInTheDocument();
    }
    expect(
      screen.getByRole("button", { name: /E se o Copom subir em dezembro\?/ }),
    ).toBeInTheDocument();
  });

  it("CA4: série desatualizada troca a abertura pela frase de juros, sem simulação, e mantém as outras seções", async () => {
    await renderWith({
      ...READY,
      status: "stale",
      state: undefined,
      previousState: undefined,
      changeAfterClose: undefined,
      simulation: undefined,
    });
    expect(
      screen.getByText(
        "Os juros estão desatualizados. O sinal volta quando a série da Selic cobrir outubro de 2026.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /E se o Copom/ })).toBeNull();
    expect(
      screen.getByRole("heading", { name: "A regra" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Selic recente" }),
    ).toBeInTheDocument();
  });

  it("sem próxima reunião cadastrada, mostra 'sem data cadastrada'", async () => {
    await renderWith({
      ...READY,
      next: null,
      nextInProgress: false,
      simulation: null,
    });
    expect(screen.getByText("sem data cadastrada")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /E se o Copom/ })).toBeNull();
  });

  it("sem reunião passada no calendário, mostra a frase própria", async () => {
    await renderWith({ ...READY, recent: [] });
    expect(
      screen.getByText("Nenhuma reunião anterior no calendário."),
    ).toBeInTheDocument();
  });
});
