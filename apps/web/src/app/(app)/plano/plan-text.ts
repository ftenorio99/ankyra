import type { AssetClass, PlanKind, PlanReason } from "@ankyra/core";
import { formatBRL } from "../../../lib/format";
import type { PlanSimulation } from "../../../server/contracts/plan";

/** Destino de cada classe, em uma linha de ordem (texto de interface). */
export const DESTINATIONS: Readonly<Record<AssetClass, string>> = {
  CDI: "LCI/LCA ou Tesouro Selic",
  IMAB5: "B5P211",
  IBOV: "BOVA11",
  IMAB5P: "IB5M11",
  IRFM: "IRFM11",
  GLOBAL: "WRLD11",
};

export const PLAN_MESSAGES = {
  empty: "Informe o valor.",
  invalid: "Valor inválido. Use números, com vírgula para os centavos.",
  waitingValue: "Informe um valor para ver as ordens.",
  noOrders: "Nenhuma ordem neste mês.",
  failed: "Não foi possível calcular agora. Tente de novo.",
  notice:
    "O app não envia ordens. Execute na sua corretora e marque como concluído.",
  noPositions: "Nenhuma posição informada.",
  noPositionsLink: "Informe suas posições para começar",
  stalePositions:
    "Suas posições foram atualizadas há mais de 7 dias. Confira antes de enviar as ordens.",
  stalePositionsLink: "Atualizar posições",
  pendingPositions: "Há posições sem classe. Elas ficam fora do cálculo.",
} as const;

export const MODE_OPTIONS = [
  { value: "contribution", label: "Só aportar" },
  { value: "rebalance", label: "Rebalancear tudo" },
];

const REASON_TEXT: Record<PlanReason, string> = {
  calendar: "fechamento de trimestre",
  "state-change": "mudança no sinal dos juros",
};

const MONTH_NAMES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

/** Competência "2026-10" → "outubro de 2026". */
export function competenceInFull(competence: string): string {
  const [year, month] = competence.split("-");
  return `${MONTH_NAMES[Number(month) - 1]} de ${year}`;
}

/** Frase do modo ou, quando difere da regra, o aviso de RN-10 (`warning`). */
export function modeSentence(
  chosen: PlanKind,
  rule: PlanKind,
  reasons: readonly PlanReason[],
): { text: string; warning: boolean } {
  if (chosen === "contribution" && rule === "contribution") {
    return {
      text: "Só aportar: compra o que está abaixo do alvo, sem vender nada. É o modo da regra neste mês.",
      warning: false,
    };
  }
  if (chosen === "rebalance" && rule === "rebalance") {
    const motives = reasons.map((reason) => REASON_TEXT[reason]).join(" e ");
    return {
      text: `Rebalancear tudo: compra e vende para voltar aos pesos-alvo. É o modo da regra neste mês, por ${motives}.`,
      warning: false,
    };
  }
  if (chosen === "rebalance") {
    return {
      text: "Fora do calendário: este é um mês de aporte. O rebalanceamento integral pode gerar vendas e imposto.",
      warning: true,
    };
  }
  return {
    text: "Fora da regra: este mês é de rebalanceamento integral. Só aportar não vende o que está acima do alvo.",
    warning: true,
  };
}

function joinList(items: readonly string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} e ${items.at(-1)}`;
}

/** Nota de RN-12 abaixo das ordens; cada parte só quando vale. `null` se vazia. */
export function explanationNote(
  simulation: Pick<PlanSimulation, "explanation" | "preferences">,
  mode: PlanKind,
): string | null {
  const parts: string[] = [];
  const { aboveTarget, zeroedByMinimum } = simulation.explanation;
  if (mode === "contribution" && aboveTarget.length > 0) {
    const names = joinList(aboveTarget.map((c) => DESTINATIONS[c]));
    parts.push(
      `${names} ${aboveTarget.length === 1 ? "está" : "estão"} acima do alvo.`,
    );
  }
  if (zeroedByMinimum.length > 0) {
    parts.push(
      `Valores abaixo de ${formatBRL(simulation.preferences.minOrderCents)} foram somados à Âncora.`,
    );
  }
  return parts.length > 0 ? parts.join(" ") : null;
}
