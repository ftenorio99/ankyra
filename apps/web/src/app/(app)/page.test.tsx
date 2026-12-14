// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import TodayPage from "./page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));

// A Hoje monta os dados no servidor; o teste entrega a visão de cada caso.
const session = vi.hoisted(() => ({ view: null as unknown }));
vi.mock("../../server/today/session-today", () => ({
  loadSessionToday: async () => session.view,
}));

const BASE = {
  competence: "2026-11",
  end: "2026-10",
  completion: { key: "contribution", params: { contributionCents: 500_000 } },
  blockers: [],
  warnings: [],
  totalCents: 47_200_000,
  window: { month: 1, of: 36 },
  blocks: [
    { id: "anchor", currentWeight: 0.381, targetWeight: 0.4 },
    { id: "inflation", currentWeight: 0.25, targetWeight: 0.2 },
    { id: "brazil", currentWeight: 0.2, targetWeight: 0.2 },
    { id: "world", currentWeight: 0.2, targetWeight: 0.2 },
  ],
  signal: {
    state: "inside",
    lastChange: null,
    changePp: null,
    monthsSince: null,
  },
  selicLastDate: "2026-10-31",
  nextCopom: { start: "2026-12-08", end: "2026-12-09", inProgress: false },
  nextRebalancing: "2026-12",
  hasPositions: true,
};

async function renderWith(overrides: Record<string, unknown> = {}) {
  session.view = { ...BASE, ...overrides };
  render(await TodayPage());
}

describe("Hoje (SPEC-48, CA1, CA8, CA9, CA10, CA11, CA12, CA14)", () => {
  it("CA1: mostra a frase de aporte, o apoio e a ação para o plano", async () => {
    await renderWith();
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Aplicar R$ 5.000. Nenhuma venda.",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Ver o plano do mês/ }),
    ).toHaveAttribute("href", "/plano");
  });

  it("CA14: a tela Hoje não mostra o rótulo de valores de exemplo", async () => {
    await renderWith();
    expect(screen.queryByText("valores de exemplo")).toBeNull();
  });

  it("CA8: o patrimônio soma as posições com classe e mostra a legenda da janela", async () => {
    await renderWith();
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
  });

  it("SPEC-118 CA15: link Finanças na seção Patrimônio na estratégia, depois de Evolução", async () => {
    await renderWith();
    const section = screen
      .getByRole("heading", { name: "Patrimônio na estratégia" })
      .closest("section")!;
    const links = Array.from(section.querySelectorAll("a"));
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/evolucao",
      "/financas",
    ]);
    expect(screen.getByRole("link", { name: /Finanças/ })).toHaveAttribute(
      "href",
      "/financas",
    );
  });

  it("CA9: quatro blocos com atual e alvo, cada um com sua barra", async () => {
    await renderWith();
    expect(screen.getAllByRole("img")).toHaveLength(4);
    expect(screen.getByText("38,1% / 40%")).toBeInTheDocument();
  });

  it("CA9: com total 0, sem linhas e com a frase de sem posições", async () => {
    await renderWith({ blocks: null, totalCents: 0, hasPositions: false });
    expect(screen.getByText("Nenhuma posição informada.")).toBeInTheDocument();
    expect(screen.queryAllByRole("img")).toHaveLength(0);
  });

  it("CA10: o sinal mostra a frase e a justificativa", async () => {
    await renderWith({
      signal: {
        state: "outside",
        lastChange: "2026-09-17",
        changePp: 0.25,
        monthsSince: 1,
      },
      completion: { key: "brazil-out", params: {} },
    });
    expect(
      screen.getByRole("heading", {
        name: "Levar o bloco Brasil para a Âncora.",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Brasil fora.")).toBeInTheDocument();
    expect(
      screen.getByText(
        "A Selic subiu em setembro de 2026. Sem nova mudança, o bloco volta no plano de janeiro de 2027.",
      ),
    ).toBeInTheDocument();
  });

  it("CA11 e CA12: data do Copom e próximo rebalanceamento", async () => {
    await renderWith();
    expect(screen.getByText("8 e 9 de dez 2026")).toBeInTheDocument();
    expect(screen.getByText("no fechamento de dezembro")).toBeInTheDocument();
  });

  it("CA7: aviso de posições antigas com o link para atualizar", async () => {
    await renderWith({
      warnings: ["stale-positions"],
    });
    expect(
      screen.getByText(
        "Suas posições foram atualizadas há mais de 7 dias. Confira antes de enviar as ordens.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Atualizar posições/ }),
    ).toHaveAttribute("href", "/carteira/posicoes");
  });

  it("CA5: sem posições, a frase pede para informá-las, com o link", async () => {
    await renderWith({
      completion: { key: "blocked", params: { blocker: "no-positions" } },
      hasPositions: false,
      totalCents: 0,
      blocks: null,
      nextCopom: null,
    });
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Informe suas posições para começar.",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Informar posições/ }),
    ).toHaveAttribute("href", "/carteira/posicoes");
    expect(screen.getByText("sem data cadastrada")).toBeInTheDocument();
  });
});

describe("Hoje: link 'por quê?' (SPEC-81 CA3)", () => {
  it.each([
    ["com posições", {}],
    [
      "sem posições",
      {
        completion: { key: "blocked", params: { blocker: "no-positions" } },
        hasPositions: false,
        totalCents: 0,
        blocks: null,
      },
    ],
    [
      "com juros desatualizados",
      { completion: { key: "blocked", params: { blocker: "stale-selic" } } },
    ],
    [
      "com sinal indisponível",
      {
        signal: {
          state: "unavailable",
          lastChange: null,
          changePp: null,
          monthsSince: null,
        },
      },
    ],
    [
      "com o mês concluído",
      { completion: { key: "month-closed", params: {} } },
    ],
  ])("%s: aponta para a lição, antes do botão de sair", async (_, view) => {
    await renderWith(view);
    const link = screen.getByRole("link", { name: /^Por quê\?/ });
    expect(link).toHaveAccessibleName("Por quê? Operando a carteira");
    expect(link).toHaveAttribute("href", "/aprender/07-operando-a-carteira");
    expect(
      link.compareDocumentPosition(
        screen.getByRole("button", { name: "Sair" }),
      ) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});
