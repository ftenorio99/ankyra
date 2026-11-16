import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ASSET_CLASSES,
  type CycleState,
  type SelicSeries,
  type SignalState,
  addMonths,
  changeAfterClose,
  cycleState,
  effectiveWeights,
  loadMethodology,
  simulateChange,
} from "../src";

const INSIDE_WITHOUT_CHANGE: CycleState = {
  state: "inside",
  lastChange: null,
  changePp: null,
  monthsSince: null,
};

/**
 * Os vetores dão a data e a variação, não o nível da Selic: os níveis abaixo
 * são só o ponto de partida dos testes.
 */
const HIKE_JUNE_2025: SelicSeries = [
  { date: "2025-05-08", value: 14.75 },
  { date: "2025-06-19", value: 15 },
];
const CUT_SEPTEMBER_2026: SelicSeries = [
  { date: "2026-08-06", value: 15 },
  { date: "2026-09-17", value: 14.75 },
];
const HYPOTHETICAL_HIKE = simulateChange(CUT_SEPTEMBER_2026, {
  date: "2026-12-10",
  changePp: 0.25,
});
const HYPOTHETICAL_HIKE_THEN_CUT = simulateChange(HYPOTHETICAL_HIKE, {
  date: "2027-01-28",
  changePp: -0.25,
});

describe("RN-04: sinal dos juros, vetores S1 a S9 (CA1)", () => {
  it("S1: nenhuma mudança na série dá dentro", () => {
    const series: SelicSeries = [
      { date: "2025-01-02", value: 14.75 },
      { date: "2025-01-03", value: 14.75 },
      { date: "2025-02-03", value: 14.75 },
    ];
    expect(cycleState(series, "2025-01")).toEqual(INSIDE_WITHOUT_CHANGE);
    expect(cycleState(series, "2026-10")).toEqual(INSIDE_WITHOUT_CHANGE);
  });

  it("S2: alta em 19/06/2025, mês 2025-06, n 0, fora", () => {
    expect(cycleState(HIKE_JUNE_2025, "2025-06")).toEqual({
      state: "outside",
      lastChange: "2025-06-19",
      changePp: 0.25,
      monthsSince: 0,
    });
  });

  it("S3: alta em 19/06/2025, mês 2025-07, n 1, fora", () => {
    expect(cycleState(HIKE_JUNE_2025, "2025-07")).toEqual({
      state: "outside",
      lastChange: "2025-06-19",
      changePp: 0.25,
      monthsSince: 1,
    });
  });

  it("S4: alta em 19/06/2025, mês 2025-08, n 2, fora", () => {
    expect(cycleState(HIKE_JUNE_2025, "2025-08")).toEqual({
      state: "outside",
      lastChange: "2025-06-19",
      changePp: 0.25,
      monthsSince: 2,
    });
  });

  it("S5: alta em 19/06/2025, mês 2025-09, n 3, dentro", () => {
    expect(cycleState(HIKE_JUNE_2025, "2025-09")).toEqual({
      state: "inside",
      lastChange: "2025-06-19",
      changePp: 0.25,
      monthsSince: 3,
    });
  });

  it("S6: corte em 17/09/2026, mês 2026-10, n 1, dentro", () => {
    expect(cycleState(CUT_SEPTEMBER_2026, "2026-10")).toEqual({
      state: "inside",
      lastChange: "2026-09-17",
      changePp: -0.25,
      monthsSince: 1,
    });
  });

  it("S7: alta hipotética em 10/12/2026 é posterior a 2026-11, n 2, dentro", () => {
    expect(cycleState(HYPOTHETICAL_HIKE, "2026-11")).toEqual({
      state: "inside",
      lastChange: "2026-09-17",
      changePp: -0.25,
      monthsSince: 2,
    });
  });

  it("S8: alta hipotética em 10/12/2026, mês 2026-12, n 0, fora", () => {
    expect(cycleState(HYPOTHETICAL_HIKE, "2026-12")).toEqual({
      state: "outside",
      lastChange: "2026-12-10",
      changePp: 0.25,
      monthsSince: 0,
    });
  });

  it("S9: alta seguida de corte em 28/01/2027, mês 2027-01, n 0, dentro", () => {
    expect(cycleState(HYPOTHETICAL_HIKE_THEN_CUT, "2027-01")).toEqual({
      state: "inside",
      lastChange: "2027-01-28",
      changePp: -0.25,
      monthsSince: 0,
    });
  });
});

describe("RN-04: validação da série da Selic", () => {
  const repeated: SelicSeries = [
    { date: "2025-06-17", value: 14.75 },
    { date: "2025-06-18", value: 14.75 },
    { date: "2025-06-18", value: 15 },
  ];
  const unordered: SelicSeries = [
    { date: "2025-06-17", value: 14.75 },
    { date: "2025-06-19", value: 15 },
    { date: "2025-06-18", value: 15 },
  ];
  const calls: [string, (series: SelicSeries) => unknown][] = [
    ["cycleState", (series) => cycleState(series, "2025-06")],
    ["changeAfterClose", (series) => changeAfterClose(series, "2025-06")],
    [
      "simulateChange",
      (series) =>
        simulateChange(series, { date: "2025-07-30", changePp: 0.25 }),
    ],
  ];

  it.each(calls)(
    "%s recusa dia repetido e série fora de ordem (CA2)",
    (_, call) => {
      expect(() => call(repeated)).toThrow(RangeError);
      expect(() => call(repeated)).toThrow(
        "série da Selic: ponto 3 (2025-06-18) com dia repetido",
      );
      expect(() => call(unordered)).toThrow(RangeError);
      expect(() => call(unordered)).toThrow(
        "série da Selic: ponto 3 (2025-06-18) fora de ordem",
      );
    },
  );

  it("recusa data que não existe (CA3)", () => {
    const series: SelicSeries = [{ date: "2026-02-30", value: 15 }];
    expect(() => cycleState(series, "2026-02")).toThrow(RangeError);
    expect(() => cycleState(series, "2026-02")).toThrow(
      /ponto 1 .*data inválida/,
    );
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, -0.25, 15.001])(
    "recusa valor %s (CA3)",
    (value) => {
      const series: SelicSeries = [
        { date: "2026-02-02", value: 15 },
        { date: "2026-02-03", value },
      ];
      expect(() => cycleState(series, "2026-02")).toThrow(RangeError);
      expect(() => cycleState(series, "2026-02")).toThrow(
        /ponto 2 .*valor inválido/,
      );
    },
  );

  it("recusa mês avaliado inválido", () => {
    expect(() => cycleState(HIKE_JUNE_2025, "2025-13")).toThrow(RangeError);
  });
});

describe("RN-04: bordas do estado do ciclo", () => {
  it("alta no último dia do mês entra no mês (CA4)", () => {
    const series: SelicSeries = [
      { date: "2025-06-02", value: 14.75 },
      { date: "2025-06-30", value: 15 },
    ];
    expect(cycleState(series, "2025-06")).toEqual({
      state: "outside",
      lastChange: "2025-06-30",
      changePp: 0.25,
      monthsSince: 0,
    });
  });

  it("alta no dia 1 do mês seguinte é ignorada (CA4)", () => {
    const series: SelicSeries = [
      { date: "2025-06-02", value: 14.75 },
      { date: "2025-07-01", value: 15 },
    ];
    expect(cycleState(series, "2025-06")).toEqual(INSIDE_WITHOUT_CHANGE);
    expect(cycleState(series, "2025-07").state).toBe("outside");
  });

  it("série vazia, de um ponto e constante dão dentro sem justificativa (CA5)", () => {
    expect(cycleState([], "2025-06")).toEqual(INSIDE_WITHOUT_CHANGE);
    expect(cycleState([{ date: "2025-06-02", value: 15 }], "2025-06")).toEqual(
      INSIDE_WITHOUT_CHANGE,
    );
    expect(
      cycleState(
        [
          { date: "2025-06-02", value: 15 },
          { date: "2025-06-03", value: 15 },
        ],
        "2025-06",
      ),
    ).toEqual(INSIDE_WITHOUT_CHANGE);
  });

  it("série diária e série só com as mudanças dão o mesmo resultado (CA5)", () => {
    const daily: SelicSeries = Array.from({ length: 30 }, (_, index) => {
      const day = index + 1;
      return {
        date: `2025-06-${String(day).padStart(2, "0")}`,
        value: day < 19 ? 14.75 : 15,
      };
    });
    const sparse: SelicSeries = [
      { date: "2025-06-01", value: 14.75 },
      { date: "2025-06-19", value: 15 },
    ];
    for (const month of ["2025-06", "2025-08", "2025-09"]) {
      expect(cycleState(daily, month)).toEqual(cycleState(sparse, month));
    }
    expect(cycleState(daily, "2025-06").lastChange).toBe("2025-06-19");
  });

  it("changePp sai arredondado a 2 casas (CA6)", () => {
    const series: SelicSeries = [
      { date: "2025-06-02", value: 13.75 },
      { date: "2025-06-19", value: 13.65 },
    ];
    expect(cycleState(series, "2025-06").changePp).toBe(-0.1);
  });
});

describe("RN-04: propriedades do sinal dos juros", () => {
  const months = Array.from({ length: 12 }, (_, index) =>
    addMonths("2025-01", index),
  );
  const offsets = Array.from({ length: 13 }, (_, index) => index);

  it("depois de uma alta, fora exatamente com monthsSince 0, 1 e 2 (CA9)", () => {
    for (const month of months) {
      const series: SelicSeries = [
        { date: `${addMonths(month, -1)}-10`, value: 10 },
        { date: `${month}-15`, value: 10.5 },
      ];
      for (const offset of offsets) {
        const result = cycleState(series, addMonths(month, offset));
        expect(result.monthsSince).toBe(offset);
        expect(result.state).toBe(offset <= 2 ? "outside" : "inside");
      }
    }
  });

  it("se a última mudança é corte, o estado é dentro (CA10)", () => {
    for (const month of months) {
      const cutOnly: SelicSeries = [
        { date: `${addMonths(month, -1)}-10`, value: 10 },
        { date: `${month}-15`, value: 9.5 },
      ];
      const hikeThenCut: SelicSeries = [
        { date: `${addMonths(month, -1)}-10`, value: 10 },
        { date: `${month}-05`, value: 10.5 },
        { date: `${month}-15`, value: 10.25 },
      ];
      for (const series of [cutOnly, hikeThenCut]) {
        for (const offset of offsets) {
          const result = cycleState(series, addMonths(month, offset));
          expect(result.lastChange).toBe(`${month}-15`);
          expect(result.state).toBe("inside");
        }
      }
    }
  });
});

describe("RN-05: pesos efetivos", () => {
  const configPath = resolve(__dirname, "../../../config/metodologia-v1.json");
  const methodology = loadMethodology(
    JSON.parse(readFileSync(configPath, "utf-8")),
  );
  const sum = (weights: Record<string, number>) =>
    ASSET_CLASSES.reduce((total, c) => total + weights[c]!, 0);

  it("RN-05: fora na v1 leva o bloco Brasil para o CDI (CA7)", () => {
    const weights = effectiveWeights(methodology, "outside");
    expect(weights.CDI).toBeCloseTo(0.6, 9);
    expect(weights.IMAB5).toBeCloseTo(0.2, 9);
    expect(weights.GLOBAL).toBeCloseTo(0.2, 9);
    expect(weights.IBOV).toBe(0);
    expect(weights.IMAB5P).toBe(0);
    expect(weights.IRFM).toBe(0);
    expect(Math.abs(sum(weights) - 1)).toBeLessThanOrEqual(1e-9);
  });

  it("RN-05: dentro devolve os pesos-alvo (CA8)", () => {
    expect(effectiveWeights(methodology, "inside")).toEqual(
      methodology.targetWeights,
    );
  });

  it("devolve objeto novo e não altera a metodologia (CA8)", () => {
    const before = structuredClone(methodology);
    for (const state of ["inside", "outside"] as const) {
      const weights = effectiveWeights(methodology, state);
      expect(weights).not.toBe(methodology.targetWeights);
      weights.CDI = 0;
    }
    expect(methodology).toEqual(before);
  });

  it("recusa estado desconhecido (CA8)", () => {
    expect(() => effectiveWeights(methodology, "fora" as SignalState)).toThrow(
      RangeError,
    );
  });
});

describe("RN-21: mudança depois do fechamento (CA11)", () => {
  it("RN-21: devolve a mudança ocorrida depois do último dia de end", () => {
    expect(changeAfterClose(HYPOTHETICAL_HIKE, "2026-11")).toEqual({
      date: "2026-12-10",
      changePp: 0.25,
    });
  });

  it("RN-21: sem mudança depois de end devolve null", () => {
    expect(changeAfterClose(HYPOTHETICAL_HIKE, "2026-12")).toBeNull();
    expect(changeAfterClose([], "2026-12")).toBeNull();
  });

  it("RN-21: mudança no próprio último dia de end não entra", () => {
    const series: SelicSeries = [
      { date: "2026-11-02", value: 14.75 },
      { date: "2026-11-30", value: 15 },
    ];
    expect(changeAfterClose(series, "2026-11")).toBeNull();
    expect(changeAfterClose(series, "2026-10")).toEqual({
      date: "2026-11-30",
      changePp: 0.25,
    });
  });

  it("RN-21: com duas mudanças depois de end, devolve a mais recente", () => {
    expect(changeAfterClose(HYPOTHETICAL_HIKE_THEN_CUT, "2026-11")).toEqual({
      date: "2027-01-28",
      changePp: -0.25,
    });
  });
});

describe("RN-22: simulação de mudança da Selic", () => {
  it("RN-22: devolve série nova com o ponto no fim, sem alterar a original (CA12)", () => {
    const original: SelicSeries = Object.freeze([
      Object.freeze({ date: "2026-09-17", value: 15 }),
    ]);
    const simulated = simulateChange(original, {
      date: "2026-12-10",
      changePp: 0.25,
    });
    expect(simulated).not.toBe(original);
    expect(simulated).toEqual([
      { date: "2026-09-17", value: 15 },
      { date: "2026-12-10", value: 15.25 },
    ]);
    expect(original).toEqual([{ date: "2026-09-17", value: 15 }]);
    expect(cycleState(simulated, "2026-12").state).toBe("outside");
    expect(cycleState(original, "2026-12").state).toBe("inside");
  });

  it("RN-22: aceita corte e arredonda o valor a 2 casas", () => {
    const simulated = simulateChange([{ date: "2026-09-17", value: 13.75 }], {
      date: "2026-12-10",
      changePp: -0.1,
    });
    expect(simulated.at(-1)).toEqual({ date: "2026-12-10", value: 13.65 });
  });

  it("RN-22: recusa entradas inválidas (CA13)", () => {
    const series: SelicSeries = [{ date: "2026-09-17", value: 0.25 }];
    const invalid: [SelicSeries, { date: string; changePp: number }, RegExp][] =
      [
        [
          [],
          { date: "2026-12-10", changePp: 0.25 },
          /série da Selic está vazia/,
        ],
        [
          series,
          { date: "2026-09-17", changePp: 0.25 },
          /precisa ser posterior/,
        ],
        [
          series,
          { date: "2026-09-16", changePp: 0.25 },
          /precisa ser posterior/,
        ],
        [series, { date: "2027-02-30", changePp: 0.25 }, /data inválida/],
        [series, { date: "2026-12-10", changePp: 0 }, /variação inválida/],
        [series, { date: "2026-12-10", changePp: 0.004 }, /variação inválida/],
        [
          series,
          { date: "2026-12-10", changePp: Number.NaN },
          /variação inválida/,
        ],
        [
          series,
          { date: "2026-12-10", changePp: Number.POSITIVE_INFINITY },
          /variação inválida/,
        ],
        [
          series,
          { date: "2026-12-10", changePp: -0.5 },
          /resultante é negativa/,
        ],
      ];
    for (const [input, change, message] of invalid) {
      expect(() => simulateChange(input, change)).toThrow(RangeError);
      expect(() => simulateChange(input, change)).toThrow(message);
    }
  });
});
