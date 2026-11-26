// RF-42: resultados dos testes históricos, copiados da tabela de
// docs/metodologia/carteira-ancora-v1.md (TIR ao ano, em %).
import type { Competence } from "@ankyra/core";

export type BacktestPeriod = "since2012" | "sinceMay2022";
export type TaxMode = "net" | "gross";

export const BACKTEST_RESULTS: Record<
  BacktestPeriod,
  {
    label: string;
    range: string;
    start: Competence;
    portfolio: Record<TaxMode, number>;
    cdi: Record<TaxMode, number>;
    /** LCI e LCA são isentas (RN-15): o mesmo valor nos dois modos. */
    lci: number;
  }
> = {
  since2012: {
    label: "Desde 2012",
    range: "De jan 2012 a out 2026",
    start: "2012-01",
    portfolio: { net: 11.3, gross: 12.7 },
    cdi: { net: 8.8, gross: 10.0 },
    lci: 9.2,
  },
  sinceMay2022: {
    label: "Desde mai 2022",
    range: "De mai 2022 a out 2026",
    start: "2022-05",
    portfolio: { net: 11.8, gross: 13.5 },
    cdi: { net: 11.3, gross: 13.2 },
    lci: 12.1,
  },
};

/** Piores momentos do teste, em %: um mês e uma janela de 12 meses. */
export const WORST_MOMENTS = { month: -4.9, twelveMonths: 3.3 };
