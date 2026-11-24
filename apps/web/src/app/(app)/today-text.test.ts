import { describe, expect, it } from "vitest";
import type { TodayView } from "../../server/contracts/today";
import {
  blocksEmptyText,
  completionText,
  copomText,
  rebalancingText,
  signalText,
  warningLines,
} from "./today-text";

function view(overrides: Partial<TodayView> = {}): TodayView {
  return {
    competence: "2026-11",
    end: "2026-10",
    completion: { key: "contribution", params: { contributionCents: 500_000 } },
    blockers: [],
    warnings: [],
    totalCents: 47_200_000,
    window: { month: 1, of: 36 },
    blocks: null,
    signal: {
      state: "inside",
      lastChange: null,
      changePp: null,
      monthsSince: null,
    },
    selicLastDate: "2026-10-31",
    nextCopom: null,
    nextRebalancing: "2026-12",
    hasPositions: true,
    ...overrides,
  };
}

describe("frase do mês (RN-25, CA1, CA2, CA4, CA5, CA6)", () => {
  it("CA1: aporte de R$ 5.000 e de R$ 5.000,50, e aporte zero", () => {
    expect(completionText(view()).headline).toBe(
      "Aplicar R$ 5.000. Nenhuma venda.",
    );
    expect(
      completionText(
        view({
          completion: {
            key: "contribution",
            params: { contributionCents: 500_050 },
          },
        }),
      ).headline,
    ).toBe("Aplicar R$ 5.000,50. Nenhuma venda.");
    expect(
      completionText(
        view({
          completion: { key: "contribution", params: { contributionCents: 0 } },
        }),
      ),
    ).toMatchObject({
      headline: "Nada a aplicar. Nenhuma venda.",
      action: { label: "Ver o plano do mês", href: "/plano" },
    });
  });

  it("CA2: rebalanceamento com 3, 1 e nenhuma ordem", () => {
    const headline = (orderCount: number) =>
      completionText(
        view({ completion: { key: "rebalance", params: { orderCount } } }),
      ).headline;
    expect(headline(3)).toBe("Rebalancear a carteira. 3 ordens.");
    expect(headline(1)).toBe("Rebalancear a carteira. 1 ordem.");
    expect(headline(0)).toBe("Rebalancear a carteira. Nenhuma ordem.");
  });

  it("CA3: levar e recompor o bloco Brasil", () => {
    expect(
      completionText(view({ completion: { key: "brazil-out", params: {} } }))
        .headline,
    ).toBe("Levar o bloco Brasil para a Âncora.");
    expect(
      completionText(view({ completion: { key: "brazil-in", params: {} } }))
        .headline,
    ).toBe("Recompor o bloco Brasil.");
  });

  it("CA4: mês concluído, com o nome do mês de alvo", () => {
    expect(
      completionText(view({ completion: { key: "month-closed", params: {} } })),
    ).toEqual({
      headline: "Mês concluído. Nada a fazer.",
      support: "O plano de novembro de 2026 foi concluído.",
      action: { label: "Ver o plano do mês", href: "/plano" },
    });
  });

  it("CA5: sem posições, o link leva a /carteira/posicoes e não há 'ver o plano'", () => {
    const text = completionText(
      view({
        completion: { key: "blocked", params: { blocker: "no-positions" } },
      }),
    );
    expect(text.headline).toBe("Informe suas posições para começar.");
    expect(text.action).toEqual({
      label: "Informar posições",
      href: "/carteira/posicoes",
    });
  });

  it("CA6: Selic desatualizada mostra o último dado e não tem ação", () => {
    const text = completionText(
      view({
        completion: { key: "blocked", params: { blocker: "stale-selic" } },
        selicLastDate: "2026-10-27",
      }),
    );
    expect(text.headline).toBe("Juros desatualizados.");
    expect(text.support).toBe(
      "O plano volta quando a série da Selic cobrir outubro de 2026. Último dado: 27 de out 2026.",
    );
    expect(text.action).toBeUndefined();
  });

  it("CA6: sem nenhum ponto na série, diz que ainda não há dados", () => {
    const text = completionText(
      view({
        completion: { key: "blocked", params: { blocker: "stale-selic" } },
        selicLastDate: null,
      }),
    );
    expect(text.support).toBe(
      "O plano volta quando a série da Selic cobrir outubro de 2026. Ainda não há dados da Selic.",
    );
  });
});

describe("avisos (RN-14, CA7)", () => {
  it("CA7: mostra os avisos só nos modos sem bloqueio nem fechamento", () => {
    const withWarnings = view({
      warnings: ["stale-positions", "pending-positions"],
    });
    const lines = warningLines(withWarnings);
    expect(lines).toEqual([
      {
        text: "Suas posições foram atualizadas há mais de 7 dias. Confira antes de enviar as ordens.",
        link: { label: "Atualizar posições", href: "/carteira/posicoes" },
      },
      { text: "Há posições sem classe. Elas ficam fora do cálculo." },
    ]);
    expect(
      warningLines(
        view({
          warnings: ["stale-positions"],
          completion: { key: "month-closed", params: {} },
        }),
      ),
    ).toEqual([]);
    expect(
      warningLines(
        view({
          warnings: ["stale-positions"],
          completion: { key: "blocked", params: { blocker: "no-positions" } },
        }),
      ),
    ).toEqual([]);
  });
});

describe("sinal dos juros (RN-04, CA10)", () => {
  it("CA10: alta recente deixa o Brasil fora e diz quando volta", () => {
    expect(
      signalText(
        {
          state: "outside",
          lastChange: "2026-09-17",
          changePp: 0.25,
          monthsSince: 1,
        },
        "2026-10",
      ),
    ).toEqual({
      headline: "Brasil fora.",
      reason:
        "A Selic subiu em setembro de 2026. Sem nova mudança, o bloco volta no plano de janeiro de 2027.",
    });
  });

  it("CA10: corte deixa o Brasil dentro", () => {
    expect(
      signalText(
        {
          state: "inside",
          lastChange: "2026-09-17",
          changePp: -0.25,
          monthsSince: 1,
        },
        "2026-10",
      ),
    ).toEqual({
      headline: "Brasil dentro.",
      reason: "A última mudança da Selic foi um corte, em setembro de 2026.",
    });
  });

  it("CA10: alta há mais de dois meses, série sem mudança e série sem cobrir fim", () => {
    expect(
      signalText(
        {
          state: "inside",
          lastChange: "2026-06-17",
          changePp: 0.25,
          monthsSince: 4,
        },
        "2026-10",
      ).reason,
    ).toBe(
      "A última alta da Selic foi em junho de 2026, há mais de dois meses.",
    );
    expect(
      signalText(
        {
          state: "inside",
          lastChange: null,
          changePp: null,
          monthsSince: null,
        },
        "2026-10",
      ),
    ).toEqual({
      headline: "Brasil dentro.",
      reason: "Nenhuma mudança da Selic na série.",
    });
    expect(
      signalText(
        {
          state: "unavailable",
          lastChange: null,
          changePp: null,
          monthsSince: null,
        },
        "2026-10",
      ),
    ).toEqual({
      headline: "Sinal indisponível.",
      reason: "A série da Selic ainda não cobre outubro de 2026.",
    });
  });
});

describe("datas e blocos (CA9, CA11, CA12)", () => {
  it("CA11: formatos de datas do Copom", () => {
    expect(
      copomText({ start: "2026-12-08", end: "2026-12-09", inProgress: false }),
    ).toBe("8 e 9 de dez 2026");
    expect(
      copomText({ start: "2026-12-08", end: "2026-12-09", inProgress: true }),
    ).toBe("8 e 9 de dez 2026 · em andamento");
    expect(
      copomText({ start: "2027-01-26", end: "2027-01-27", inProgress: false }),
    ).toBe("26 e 27 de jan 2027");
    expect(
      copomText({ start: "2027-03-31", end: "2027-04-01", inProgress: false }),
    ).toBe("31 de mar e 1 de abr 2027");
    expect(
      copomText({ start: "2026-12-31", end: "2027-01-01", inProgress: false }),
    ).toBe("31 de dez 2026 e 1 de jan 2027");
    expect(
      copomText({ start: "2026-12-08", end: "2026-12-08", inProgress: false }),
    ).toBe("8 de dez 2026");
  });

  it("CA12: próximo rebalanceamento sem ano", () => {
    expect(rebalancingText("2026-12")).toBe("no fechamento de dezembro");
    expect(rebalancingText("2027-03")).toBe("no fechamento de março");
  });

  it("CA9: texto dos blocos sem posições e sem nenhuma com classe", () => {
    expect(blocksEmptyText(view({ hasPositions: false }))).toBe(
      "Nenhuma posição informada.",
    );
    expect(blocksEmptyText(view({ hasPositions: true }))).toBe(
      "Nenhuma posição com classe. Mapeie as posições na carteira.",
    );
  });
});
