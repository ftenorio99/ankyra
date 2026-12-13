import type { AssetClass, PlanKind, PlanReason } from "@ankyra/core";
import { civilDateInSaoPaulo } from "../../../lib/civil-date";
import { formatBRL, formatBRLShort, formatDayMonth } from "../../../lib/format";
import type {
  ContributionSuggestionDto,
  OrderTaxDto,
  PlanSimulation,
} from "../../../server/contracts/plan";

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

/** Mês 1 a 12 → "outubro", sem ano. */
export function monthNameInFull(month: number): string {
  const name = MONTH_NAMES[month - 1];
  if (name === undefined) {
    throw new RangeError(`monthNameInFull: mês inválido (${month})`);
  }
  return name;
}

/** Competência "2026-10" → "outubro de 2026". */
export function competenceInFull(competence: string): string {
  const [year, month] = competence.split("-");
  return `${monthNameInFull(Number(month))} de ${year}`;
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

/** Aviso mostrado uma vez quando alguma venda tem imposto estimado (RN-15). */
export const TAX_NOTE = "Estimativa. Confira com o seu preço médio.";

/** Frases de imposto de uma venda (RN-15), na ordem da tela; só as que valem. */
export function taxSentences(tax: OrderTaxDto): string[] {
  const sentences: string[] = [];
  if (tax.estimatedCents !== null) {
    sentences.push(`Imposto estimado: ${formatBRL(tax.estimatedCents)}`);
  }
  if (tax.exemptCents > 0) sentences.push("LCI/LCA: isenta.");
  if (tax.notCalculatedCents > 0) {
    sentences.push("Outros títulos: o app não calcula.");
  }
  if (tax.missingData.length > 0) {
    const codes = joinList(tax.missingData.map((item) => item.code));
    sentences.push(
      `Sem dados para estimar ${codes}: informe quantidade e preço médio em Posições.`,
    );
  }
  return sentences;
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

/** Textos do fechamento do mês: conclusão, histórico e reabertura (SPEC-47). */
export const CLOSE_TEXT = {
  beforeConclude: "Antes de concluir",
  checks: [
    "Conferi as posições",
    "Enviei as ordens",
    "As ordens foram executadas",
  ],
  concludeButton: "Concluir o mês",
  concludeFailed: "Não foi possível concluir agora. Tente de novo.",
  competenceChanged:
    "O mês mudou. Recarregue a página para ver o plano do mês novo.",
  closedTitle: "Mês concluído.",
  reopenButton: "Reabrir o mês",
  reopenWarning:
    "O fechamento fica no histórico, marcado como reaberto, e o plano volta a ser calculado.",
  reopenConfirm: "Confirmar reabertura",
  reopenCancel: "Cancelar",
  reopenFailed: "Não foi possível reabrir agora. Tente de novo.",
  historyLink: "Meses concluídos →",
  historyTitle: "Meses concluídos",
  historyEmpty: "Nenhum mês concluído ainda.",
  historyEmptyLink: "Ir para o plano →",
  planLink: "← Plano do mês",
} as const;

const SIGNAL_TEXT = {
  inside: "Brasil dentro.",
  outside: "Brasil fora.",
} as const;

/** Data do instante ISO em São Paulo, como `dd/mm/aaaa` (SPEC-47, CA18). */
export function formatDateBR(iso: string): string {
  const [year, month, day] = civilDateInSaoPaulo(new Date(iso)).split("-");
  return `${day}/${month}/${year}`;
}

/** Sinal do fechamento em uma frase, como `Brasil dentro.`. */
export function signalText(state: keyof typeof SIGNAL_TEXT): string {
  return SIGNAL_TEXT[state];
}

/** Nome do modo na interface: "Só aportar" ou "Rebalancear tudo". */
export function modeLabel(planType: PlanKind): string {
  return (
    MODE_OPTIONS.find((option) => option.value === planType)?.label ?? planType
  );
}

/** Modo do fechamento, com " · fora da regra" quando a escolha difere da regra. */
export function closeModeText(
  planType: PlanKind,
  outsideCalendar: boolean,
): string {
  return `Modo: ${modeLabel(planType)}${outsideCalendar ? " · fora da regra" : ""}`;
}

/**
 * Textos do aporte sugerido pelo saldo (SPEC-114, RN-27). Sempre "Sugerido
 * pelo saldo": o app não recomenda quanto aplicar (ADR 0008).
 */
export const SUGGESTION_TEXT = {
  headline: (value: string) => `Sugerido pelo saldo: ${value}`,
  action: "Usar",
  actionLabel: (value: string) => `Usar ${value} como aporte`,
  withObligations: (cash: string, reserve: string, obligations: string) =>
    `Caixa ${cash} − reserva ${reserve} − obrigações ${obligations}`,
  withoutObligations: (cash: string, reserve: string) =>
    `Caixa ${cash} − reserva ${reserve} · obrigações não consideradas`,
  synced: (date: string) => `sincronizado em ${date}`,
  obligationsIncomplete:
    "Há obrigações sem valor informado; o desconto pode ser maior.",
  stale: (date: string) =>
    `Sem sugestão pelo saldo: o caixa foi sincronizado em ${date}, há mais de 7 dias.`,
  noAccounts:
    "Sem sugestão pelo saldo: nenhuma conta de depósito sincronizada.",
} as const;

export type SuggestionLines =
  | {
      kind: "available";
      headline: string;
      detail: string;
      actionLabel: string;
      /** Aviso de obrigação sem valor (RN-30), ou `null`. */
      notice: string | null;
    }
  | { kind: "reason"; text: string };

/** Linhas da sugestão para a tela; `null` sem conexão (a tela fica como antes). */
export function suggestionLines(
  suggestion: ContributionSuggestionDto | null,
  now: Date,
): SuggestionLines | null {
  if (suggestion === null) return null;
  if (suggestion.status === "no_accounts") {
    return { kind: "reason", text: SUGGESTION_TEXT.noAccounts };
  }
  const date = formatDayMonth(suggestion.syncedAt, now);
  if (suggestion.status === "stale") {
    return { kind: "reason", text: SUGGESTION_TEXT.stale(date) };
  }
  const value = formatBRLShort(suggestion.suggestedCents);
  const cash = formatBRLShort(suggestion.availableCashCents);
  const reserve = formatBRLShort(suggestion.reserveCents);
  const terms =
    suggestion.obligationsConsidered && suggestion.dueObligationsCents !== null
      ? SUGGESTION_TEXT.withObligations(
          cash,
          reserve,
          formatBRLShort(suggestion.dueObligationsCents),
        )
      : SUGGESTION_TEXT.withoutObligations(cash, reserve);
  return {
    kind: "available",
    headline: SUGGESTION_TEXT.headline(value),
    detail: `${terms} · ${SUGGESTION_TEXT.synced(date)}`,
    actionLabel: SUGGESTION_TEXT.actionLabel(value),
    notice:
      suggestion.obligationsConsidered && suggestion.obligationsIncomplete
        ? SUGGESTION_TEXT.obligationsIncomplete
        : null,
  };
}

/** Valor da sugestão no formato do campo, sem o "R$ " ("4.499,00"). */
export function suggestionFieldText(cents: number): string {
  return formatBRL(cents).replace(/^R\$ /, "");
}
