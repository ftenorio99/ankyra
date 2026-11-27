// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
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
  focus: {
    surveyDate: "2026-11-20",
    next: { meeting: "R8/2026", median: "13.7500" },
    eighthAhead: { meeting: "R7/2027", median: "11.1250" },
  },
  thermometer: {
    usdBrl: { competence: "2026-10", value: "5.4350" },
    ipca12m: { competence: "2026-09", value: "4.5800" },
  },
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

const STALE = {
  ...READY,
  status: "stale",
  state: undefined,
  previousState: undefined,
  changeAfterClose: undefined,
  simulation: undefined,
};

/** Valor da linha com o rótulo dado, no texto da própria linha. */
function row(label: string) {
  return screen.getByText(label).parentElement;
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
    await renderWith(STALE);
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

describe("Sinais: Focus (SPEC-55)", () => {
  it("CA1: mostra a Selic na próxima reunião e em cerca de 12 meses, no lugar das linhas antigas", async () => {
    await renderWith(READY);
    expect(row("Selic na próxima reunião")).toHaveTextContent("13,75%");
    expect(row("Selic em cerca de 12 meses")).toHaveTextContent("11,125%");
    expect(screen.queryByText("Selic no fim do ano")).toBeNull();
    expect(screen.queryByText("Inflação em 12 meses")).toBeNull();
  });

  it("CA2: a data da pesquisa aparece com o nome do Focus, sem a frase antiga", async () => {
    await renderWith(READY);
    expect(
      screen.getByText("Pesquisa Focus de 20 de nov 2026. É só um termômetro."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Os números chegam/)).toBeNull();
  });

  it("CA4: sem expectativa, a seção diz isso, sem números", async () => {
    await renderWith({ ...READY, focus: null });
    expect(
      screen.getByText("Não há expectativa do Focus. É só um termômetro."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Selic na próxima reunião")).toBeNull();
    expect(screen.queryByText("Selic em cerca de 12 meses")).toBeNull();
  });

  it("CA4: sem a oitava reunião, só a linha de 12 meses fica sem expectativa", async () => {
    await renderWith({
      ...READY,
      focus: { ...READY.focus, eighthAhead: null },
    });
    expect(row("Selic na próxima reunião")).toHaveTextContent("13,75%");
    expect(row("Selic em cerca de 12 meses")).toHaveTextContent(
      "sem expectativa do Focus",
    );
  });

  it("CA5: com a série da Selic desatualizada, a seção continua com os números", async () => {
    await renderWith(STALE);
    expect(row("Selic na próxima reunião")).toHaveTextContent("13,75%");
  });
});

describe("Sinais: câmbio e inflação (SPEC-58)", () => {
  const NO_THERMOMETER = { usdBrl: null, ipca12m: null };

  it("CA10: a seção vem depois de 'O que o mercado espera', com os valores, o mês de cada um e a frase de contexto", async () => {
    await renderWith(READY);
    const headings = screen
      .getAllByRole("heading", { level: 2 })
      .map((heading) => heading.textContent);
    const focusAt = headings.indexOf("O que o mercado espera");
    expect(focusAt).toBeGreaterThanOrEqual(0);
    expect(headings[focusAt + 1]).toBe("Câmbio e inflação");

    const usd = row("Dólar, PTAX de fim de mês");
    expect(usd).toHaveTextContent("R$ 5,44");
    expect(usd).toHaveTextContent("Dado de outubro de 2026.");
    const ipca = row("IPCA em 12 meses");
    expect(ipca).toHaveTextContent("4,58%");
    expect(ipca).toHaveTextContent("Dado de setembro de 2026.");
    expect(
      screen.getByText(
        "Câmbio e inflação são só contexto. Não mudam a carteira.",
      ),
    ).toBeInTheDocument();
  });

  it("CA11: sem nenhum indicador, as duas linhas dizem 'sem dado gravado' e o resto da tela não muda", async () => {
    await renderWith({ ...READY, thermometer: NO_THERMOMETER });
    expect(row("Dólar, PTAX de fim de mês")).toHaveTextContent(
      /^Dólar, PTAX de fim de mêssem dado gravado$/,
    );
    expect(row("IPCA em 12 meses")).toHaveTextContent(
      /^IPCA em 12 mesessem dado gravado$/,
    );
    expect(screen.queryByText(/^Dado de /)).toBeNull();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Nada a fazer. O bloco Brasil fica.",
    );
    expect(
      screen.getByText(
        "Câmbio e inflação são só contexto. Não mudam a carteira.",
      ),
    ).toBeInTheDocument();
  });

  it("CA11: com só o IPCA gravado, só a linha do dólar diz 'sem dado gravado'", async () => {
    await renderWith({
      ...READY,
      thermometer: {
        usdBrl: null,
        ipca12m: { competence: "2026-09", value: "-0.2500" },
      },
    });
    expect(row("Dólar, PTAX de fim de mês")).toHaveTextContent(
      "sem dado gravado",
    );
    const ipca = row("IPCA em 12 meses");
    expect(ipca).toHaveTextContent("−0,25%");
    expect(ipca).not.toHaveTextContent("sem dado gravado");
  });

  it("CA12: dado antigo continua visível com o mês dele", async () => {
    await renderWith({
      ...READY,
      thermometer: {
        usdBrl: { competence: "2026-10", value: "5.4350" },
        ipca12m: { competence: "2025-03", value: "5.4800" },
      },
    });
    const ipca = row("IPCA em 12 meses");
    expect(ipca).toHaveTextContent("5,48%");
    expect(ipca).toHaveTextContent("Dado de março de 2025.");
  });
});

describe("Sinais: link 'por quê?' (SPEC-81 CA5)", () => {
  function expectWhyLink() {
    const link = screen.getByRole("link", { name: /^Por quê\?/ });
    expect(link).toHaveAccessibleName("Por quê? Regras de gestão testadas");
    expect(link).toHaveAttribute(
      "href",
      "/aprender/05-regras-de-gestao-testadas",
    );
  }

  it.each([
    ["dentro", READY],
    [
      "fora",
      {
        ...READY,
        state: { ...READY.state, state: "outside", changePp: 0.25 },
        previousState: "outside",
        simulation: null,
      },
    ],
    ["indisponível", STALE],
  ])("com o sinal %s, aponta para a lição", async (_, view) => {
    await renderWith(view);
    expectWhyLink();
  });

  it("continua na tela depois de simular a alta", async () => {
    await renderWith(READY);
    await userEvent.setup().click(
      screen.getByRole("button", {
        name: /E se o Copom subir em dezembro\?/,
      }),
    );
    expect(screen.queryByRole("button", { name: /E se o Copom/ })).toBeNull();
    expectWhyLink();
  });
});
