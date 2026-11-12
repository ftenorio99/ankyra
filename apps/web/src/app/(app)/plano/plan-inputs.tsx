"use client";

import { Selector, ValueField } from "../../../components";

const MODES = [
  { value: "contribution", label: "Só aportar" },
  { value: "rebalance", label: "Rebalancear tudo" },
];

const ignore = () => {};

/** Campo de valor e modo do plano, somente leitura até o cálculo chegar (story 2.x). */
export function PlanInputs({
  contribution,
  mode,
}: {
  contribution: string;
  mode: string;
}) {
  return (
    <>
      <ValueField
        label="Quanto você vai aplicar?"
        prefix="R$"
        value={contribution}
        onChange={ignore}
        readOnly
      />
      <Selector
        legend="Modo"
        name="plan-mode"
        options={MODES}
        value={mode}
        onChange={ignore}
        disabled
      />
    </>
  );
}
