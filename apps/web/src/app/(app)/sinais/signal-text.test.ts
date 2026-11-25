import { describe, expect, it } from "vitest";
import type { ReadySignalView } from "./signal-text";
import {
  amountText,
  changeAfterCloseText,
  conclusionText,
  decisionText,
  focusNoteText,
  focusRateText,
  indicatorMonthText,
  ipcaText,
  justificationText,
  simulationLinkText,
  simulationTexts,
  staleText,
  usdBrlText,
} from "./signal-text";

function ready(overrides: Partial<ReadySignalView> = {}): ReadySignalView {
  return {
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
    simulation: null,
    focus: null,
    ...overrides,
  } as ReadySignalView;
}

describe("conclusão da abertura (RN-04, CA2)", () => {
  it("CA2: as quatro combinações de estado anterior e atual", () => {
    expect(conclusionText("inside", "inside")).toBe(
      "Nada a fazer. O bloco Brasil fica.",
    );
    expect(conclusionText("outside", "inside")).toBe(
      "Brasil volta. O plano deste mês rebalanceia a carteira.",
    );
    expect(conclusionText("inside", "outside")).toBe(
      "Brasil sai. O plano deste mês leva o bloco para a Âncora.",
    );
    expect(conclusionText("outside", "outside")).toBe(
      "Brasil continua fora. O valor fica na Âncora.",
    );
  });
});

describe("justificativa (RN-04, CA3)", () => {
  it("CA3: corte com a data e a variação", () => {
    expect(justificationText(ready())).toBe(
      "A última mudança da Selic foi um corte de 0,25 pp, em 17 de set 2026.",
    );
  });

  it("CA3: alta com estado fora diz quando o bloco volta", () => {
    const view = ready({
      state: {
        state: "outside",
        lastChange: "2026-09-10",
        changePp: 0.25,
        monthsSince: 1,
      },
      previousState: "outside",
    });
    expect(justificationText(view)).toBe(
      "A última mudança da Selic foi uma alta de 0,25 pp, em 10 de set 2026. O bloco volta no fechamento de dezembro, se não houver nova alta.",
    );
  });

  it("CA3: alta com estado dentro diz que já passaram os dois meses", () => {
    const view = ready({
      state: {
        state: "inside",
        lastChange: "2026-09-10",
        changePp: 0.25,
        monthsSince: 3,
      },
    });
    expect(justificationText(view)).toBe(
      "A última mudança da Selic foi uma alta de 0,25 pp, em 10 de set 2026, e já passaram os dois meses seguintes.",
    );
  });

  it("CA3: série sem mudança", () => {
    const view = ready({
      state: {
        state: "inside",
        lastChange: null,
        changePp: null,
        monthsSince: null,
      },
    });
    expect(justificationText(view)).toBe(
      "Não há mudança da meta Selic na série gravada.",
    );
  });
});

describe("aviso de RN-21 (CA5)", () => {
  it("CA5: alta depois do fim de fim, com o mês do alvo", () => {
    const view = ready({
      changeAfterClose: { date: "2026-11-05", changePp: 0.25 },
    });
    expect(changeAfterCloseText(view)).toBe(
      "A Selic mudou em 5 de nov 2026 (alta de 0,25 pp). A regra será reavaliada no fechamento de novembro. O plano deste mês não muda.",
    );
  });

  it("CA5: sem mudança depois de fim, não há aviso", () => {
    expect(changeAfterCloseText(ready())).toBeNull();
  });
});

describe("decisões das reuniões (RF-32, CA7)", () => {
  it("CA7: alta, corte, manutenção e aguardando o dado", () => {
    expect(
      decisionText({
        kind: "rise",
        date: "2026-09-17",
        changePp: 0.25,
        value: 14.75,
      }),
    ).toBe("alta de 0,25 pp, para 14,75%");
    expect(
      decisionText({
        kind: "cut",
        date: "2026-09-17",
        changePp: -0.25,
        value: 14.5,
      }),
    ).toBe("corte de 0,25 pp, para 14,50%");
    expect(decisionText({ kind: "hold", value: 14.5 })).toBe(
      "manutenção em 14,50%",
    );
    expect(decisionText({ kind: "pending" })).toBe(
      "aguardando o dado do Banco Central",
    );
  });
});

describe("estado desatualizado (RN-23, CA4)", () => {
  it("CA4: frase com o último mês coberto", () => {
    expect(staleText("2026-10")).toBe(
      "Os juros estão desatualizados. O sinal volta quando a série da Selic cobrir outubro de 2026.",
    );
  });
});

describe("simulação (RN-22, CA9, CA10)", () => {
  const simulation = {
    meeting: { start: "2026-12-08", end: "2026-12-09" },
    date: "2026-12-10",
    changePp: 0.25,
    outsideFrom: "2026-12",
    outsideTo: "2027-02",
    returnsIn: "2027-03",
    amountToAnchorCents: 1_000_000,
  };

  it("CA9: link, conclusão e apoio da alta de dezembro", () => {
    expect(simulationLinkText(simulation)).toBe(
      "E se o Copom subir em dezembro?",
    );
    expect(simulationTexts(simulation)).toEqual({
      conclusion: "Brasil fora de dezembro de 2026 a fevereiro de 2027.",
      support:
        "Com uma alta de 0,25 pp em 10 de dez 2026, o bloco Brasil sai no fechamento de dezembro e volta no de março, se não houver nova alta.",
    });
  });

  it("CA10: a reunião que termina no último dia do mês mantém o mês do fim no link", () => {
    expect(
      simulationLinkText({
        ...simulation,
        meeting: { start: "2027-03-30", end: "2027-03-31" },
        date: "2027-04-01",
        outsideFrom: "2027-04",
        outsideTo: "2027-06",
        returnsIn: "2027-07",
      }),
    ).toBe("E se o Copom subir em março?");
  });

  it("CA9: mesmo ano, meses em um só ano", () => {
    expect(
      simulationTexts({
        ...simulation,
        outsideFrom: "2026-09",
        outsideTo: "2026-11",
      }).conclusion,
    ).toBe("Brasil fora de setembro a novembro de 2026.");
  });

  it("CA11: valor em reais, zero e sem posições", () => {
    expect(amountText(1_000_000)).toBe(
      "Iriam R$ 10.000,00 do bloco Brasil para a Âncora, pelos valores atuais das suas posições.",
    );
    expect(amountText(0)).toBe("Hoje não há valor no bloco Brasil para mover.");
    expect(amountText(null)).toBeNull();
  });
});

describe("Focus (SPEC-55)", () => {
  it("CA1: percentual com vírgula e ao menos duas casas, sem arredondar", () => {
    expect(focusRateText("13.7500")).toBe("13,75%");
    expect(focusRateText("13.0000")).toBe("13,00%");
    expect(focusRateText("13.5000")).toBe("13,50%");
    expect(focusRateText("11.1250")).toBe("11,125%");
    expect(focusRateText("11.0625")).toBe("11,0625%");
    expect(focusRateText("10.0000")).toBe("10,00%");
  });

  it("CA2: com pesquisa, a frase traz o Focus, a data e o aviso de termômetro", () => {
    expect(focusNoteText("2026-11-20")).toBe(
      "Pesquisa Focus de 20 de nov 2026. É só um termômetro.",
    );
  });

  it("CA4: sem pesquisa, a frase diz que não há expectativa", () => {
    expect(focusNoteText(null)).toBe(
      "Não há expectativa do Focus. É só um termômetro.",
    );
  });
});

describe("textos do termômetro (SPEC-58 CA9)", () => {
  it("dólar com duas casas, arredondando a terceira meio para cima", () => {
    expect(usdBrlText("5.4350")).toBe("R$ 5,44");
    expect(usdBrlText("5.4349")).toBe("R$ 5,43");
    expect(usdBrlText("5.9950")).toBe("R$ 6,00");
  });

  it("IPCA com vírgula, ao menos duas casas e o menos tipográfico", () => {
    expect(ipcaText("4.6800")).toBe("4,68%");
    expect(ipcaText("-0.2500")).toBe("−0,25%");
    expect(ipcaText("0.0000")).toBe("0,00%");
    expect(ipcaText("10.1250")).toBe("10,125%");
  });

  it("nota do mês do dado, por extenso", () => {
    expect(indicatorMonthText("2026-10")).toBe("Dado de outubro de 2026.");
    expect(indicatorMonthText("2025-03")).toBe("Dado de março de 2025.");
  });
});
