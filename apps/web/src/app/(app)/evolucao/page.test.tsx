// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { SessionEvolution } from "../../../server/evolution/session-evolution";
import EvolutionPage from "./page";

// A tela monta a vista no servidor; aqui o carregador é simulado.
const session = vi.hoisted(() => ({ evolution: null as unknown }));
vi.mock("../../../server/evolution/session-evolution", () => ({
  loadSessionEvolution: async () => session.evolution,
}));

const WINDOW = {
  month: 3,
  of: 36 as const,
  start: "2026-11",
  end: "2029-10",
};

const BASE = {
  month: "2026-10",
  theoretical: 100,
  cdi: 100,
  lci: 100,
  real: 100,
};

const POINTS = [
  BASE,
  { month: "2026-11", theoretical: 101.1, cdi: 101, lci: 100.9, real: 101 },
  { month: "2026-12", theoretical: 102, cdi: 102, lci: 101.8, real: 102.5 },
];

const WARNING =
  "A cota real parte dos fechamentos: resgate ou aporte diferente do plano aparece como retorno.";
const WAITING =
  "Faltam retornos mensais da janela. O gráfico volta depois da próxima atualização dos dados.";

const ready = (
  view: Partial<Extract<SessionEvolution, { status: "ready" }>["view"]> = {},
): SessionEvolution => ({
  status: "ready",
  view: { window: WINDOW, through: "2026-12", points: POINTS, ...view },
});

async function renderWith(evolution: SessionEvolution) {
  session.evolution = evolution;
  return render(await EvolutionPage());
}

const heading = () => screen.getByRole("heading", { level: 1 });
const row = (label: string) => screen.getByText(label).parentElement;

describe("Evolução (SPEC-54)", () => {
  it("RN-18: mostra o mês da janela, o julgamento em nov 2029 e a barra (CA1)", async () => {
    const { container } = await renderWith(ready());
    expect(heading()).toHaveTextContent("Mês 3 de 36. Julgamento em nov 2029.");
    const bar = screen.getByRole("img", { name: "Mês 3 de 36 da janela" });
    expect((bar.firstElementChild as HTMLElement).style.width).toMatch(
      /^8\.333/,
    );
    expect(container.textContent).not.toContain("valores de exemplo");
    expect(screen.getByRole("link", { name: /Hoje/ })).toHaveAttribute(
      "href",
      "/",
    );
  });

  it("RN-18: antes da janela, avisa o início, sem barra e sem gráfico (CA1)", async () => {
    const { container } = await renderWith(
      ready({ window: null, through: null, points: [BASE] }),
    );
    expect(heading()).toHaveTextContent("A janela começa em nov 2026.");
    expect(screen.queryByRole("img")).toBeNull();
    expect(container.querySelector("svg")).toBeNull();
    expect(container.textContent).not.toContain("valores de exemplo");
  });

  it("CA1: sem retornos mensais, mostra a frase no lugar do gráfico", async () => {
    const { container } = await renderWith(
      ready({ through: null, points: [BASE] }),
    );
    expect(screen.getByText(WAITING)).toBeInTheDocument();
    expect(screen.queryByText(/primeiro mês fechado/)).toBeNull();
    expect(container.querySelector("svg")).toBeNull();
  });

  it("CA2: com retornos e sem fechamentos, o gráfico aparece com real nulo", async () => {
    const { container } = await renderWith(
      ready({ points: POINTS.map((point) => ({ ...point, real: null })) }),
    );
    expect(container.querySelector("svg")).not.toBeNull();
    expect(screen.queryByText(WAITING)).toBeNull();
  });

  it("RN-17: o aviso da cota real acompanha a linha dela (CA5)", async () => {
    const { container } = await renderWith(ready());
    expect(container.querySelector("svg")).not.toBeNull();
    expect(screen.getByText(WARNING)).toBeInTheDocument();
  });

  it("RN-17: sem cota real, não há aviso (CA5)", async () => {
    await renderWith(
      ready({ points: POINTS.map((point) => ({ ...point, real: null })) }),
    );
    expect(screen.queryByText(WARNING)).toBeNull();
  });

  it("com a série incompleta, mantém a abertura, as referências e o combinado (CA10)", async () => {
    const { container } = await renderWith({
      status: "incomplete",
      window: WINDOW,
    });
    expect(heading()).toHaveTextContent("Mês 3 de 36. Julgamento em nov 2029.");
    expect(
      screen.getByText(
        "Faltam retornos de um mês. O gráfico volta depois da próxima atualização dos dados.",
      ),
    ).toBeInTheDocument();
    expect(container.querySelector("svg")).toBeNull();
    for (const label of [
      "O que os testes mostraram",
      "Nos piores momentos do teste",
      "Combinado da v1",
    ]) {
      expect(screen.getByRole("heading", { name: label })).toBeInTheDocument();
    }
  });

  it("RN-18: mostra os piores momentos e o combinado da v1 (CA13)", async () => {
    await renderWith(ready());
    expect(row("Pior mês")).toHaveTextContent("−4,9%");
    expect(row("Pior janela de 12 meses")).toHaveTextContent("+3,3%");
    expect(row("Régua")).toHaveTextContent(
      "LCI/LCA líquida (92% do CDI) e CDI",
    );
    expect(row("Janela")).toHaveTextContent("36 meses, de nov/2026 a out/2029");
    expect(row("Julgamento")).toHaveTextContent("nov 2029");
    for (const text of [
      "Até o julgamento, o acompanhamento é informativo. Resultado de poucos meses não muda a v1.",
      "Sinais de que a hipótese falhou, para abrir uma v2:",
      "A carteira fica abaixo da LCI/LCA líquida na janela de 36 meses.",
      "Em estresse local, o bloco Mundo deixa de compensar o bloco Brasil.",
      "Não mexer nas regras durante a janela. Mudança de regra é uma nova versão.",
    ]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
  });

  it("RN-20: só lê, sem botão, formulário nem compra ou venda (CA14)", async () => {
    const { container } = await renderWith(ready());
    expect(screen.queryByRole("button")).toBeNull();
    expect(container.querySelector("button, form")).toBeNull();
    expect(
      Array.from(container.querySelectorAll("input"), (input) => input.type),
    ).toEqual(["radio", "radio", "radio", "radio"]);
    expect(container.textContent).not.toMatch(/comprar|vender/i);
  });
});

describe("Evolução: link 'por quê?' (SPEC-81 CA6)", () => {
  it.each<[string, SessionEvolution]>([
    ["antes da janela", ready({ window: null, through: null, points: [BASE] })],
    ["com retornos faltando", { status: "incomplete", window: WINDOW }],
    ["sem retornos mensais", ready({ through: null, points: [BASE] })],
    ["com gráfico", ready()],
  ])("%s: aponta para a lição", async (_name, evolution) => {
    await renderWith(evolution);
    const link = screen.getByRole("link", { name: /^Por quê\?/ });
    expect(link).toHaveAccessibleName("Por quê? Como testar sem se enganar");
    expect(link).toHaveAttribute(
      "href",
      "/aprender/02-como-testar-sem-se-enganar",
    );
  });
});
