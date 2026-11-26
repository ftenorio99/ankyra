"use client";

import { useState } from "react";
import { ListRow, Section, Selector } from "../../../components";
import screen from "../screen.module.css";
import {
  BACKTEST_RESULTS,
  type BacktestPeriod,
  type TaxMode,
} from "./backtest-results";

const PERIODS = (Object.keys(BACKTEST_RESULTS) as BacktestPeriod[]).map(
  (value) => ({ value, label: BACKTEST_RESULTS[value].label }),
);

const TAX_MODES: Array<{ value: TaxMode; label: string }> = [
  { value: "net", label: "Após IR e taxas" },
  { value: "gross", label: "Bruto" },
];

const oneDecimal = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const yearly = (value: number) => `${oneDecimal.format(value)}% a.a.`;

/**
 * "O que os testes mostraram" (RF-42): valores fixos por período e imposto. A
 * troca é só no cliente, sem chamada à rede.
 */
export function BacktestResultsSection() {
  const [period, setPeriod] = useState<BacktestPeriod>("since2012");
  const [taxMode, setTaxMode] = useState<TaxMode>("net");
  const result = BACKTEST_RESULTS[period];
  return (
    <Section label="O que os testes mostraram">
      <div className={screen.selectors}>
        <Selector
          legend="Período"
          name="backtest-period"
          options={PERIODS}
          value={period}
          onChange={(value) => setPeriod(value as BacktestPeriod)}
        />
        <Selector
          legend="Imposto"
          name="backtest-tax"
          options={TAX_MODES}
          value={taxMode}
          onChange={(value) => setTaxMode(value as TaxMode)}
        />
      </div>
      <ListRow
        label="Carteira Âncora"
        value={yearly(result.portfolio[taxMode])}
      />
      <ListRow label="LCI/LCA" value={yearly(result.lci)} />
      <ListRow label="CDI" value={yearly(result.cdi[taxMode])} />
      <p className={screen.note}>
        {result.range}, com R$ 100 mil iniciais e R$ 5 mil por mês. Resultados
        de testes históricos. O que vale é o acompanhamento a partir de
        nov/2026.
      </p>
    </Section>
  );
}
