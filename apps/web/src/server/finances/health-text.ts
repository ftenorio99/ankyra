import type { HealthAlert } from "@ankyra/core";
import {
  formatBRL,
  formatCivilDayMonth,
  formatCompetence,
} from "../../lib/format";

/**
 * Frases dos alertas de RN-30 (SPEC-118): fatos curtos, valores no formato
 * brasileiro, sem imperativo nem recomendação (`linguagem-e-avisos.md`,
 * ADR 0008). Nunca vão para log.
 */

function plural(count: number, one: string, many: string): string {
  return count === 1 ? one : many;
}

/** A frase de um alerta, a partir dos fatos do núcleo. */
export function alertMessage(alert: HealthAlert): string {
  const facts = alert.facts;
  switch (facts.code) {
    case "cash_below_obligations":
      return `O caixa disponível não cobre as obrigações vencidas e próximas: faltam ${formatBRL(facts.shortfallCents)}.`;
    case "liquidity_unknown":
      if (facts.missingCash) {
        return "Liquidez não calculada: nenhuma conta de depósito sincronizada.";
      }
      if (facts.missingObligationValue) {
        return "Liquidez não calculada: falta o valor de alguma obrigação vencida ou próxima.";
      }
      return "Liquidez não calculada: alguma obrigação vencida ou próxima vem de dados antigos ou não atualizados.";
    case "outflow_exceeds_inflow":
      return `As saídas de ${formatCompetence(facts.competence)} passam as entradas em ${formatBRL(-facts.resultCents)}.`;
    case "high_card_usage":
      return facts.count === 1
        ? "1 cartão usa 80% ou mais do limite."
        : `${facts.count} cartões usam 80% ou mais do limite.`;
    case "installments_weigh_on_inflow":
      return `As parcelas dos empréstimos somam ${Math.floor(facts.shareBasisPoints / 100)}% das entradas de ${formatCompetence(facts.competence)}.`;
    case "loan_incomplete":
      return `${facts.count} ${plural(facts.count, "empréstimo", "empréstimos")} com dados incompletos.`;
    case "card_bill_due": {
      const date = formatCivilDayMonth(facts.earliestDueDate);
      return facts.count === 1
        ? `Fatura de cartão a vencer em ${date}.`
        : `${facts.count} faturas de cartão a vencer; a primeira em ${date}.`;
    }
    case "month_uncategorized":
      return `As transações de ${formatCompetence(facts.competence)} vieram sem categoria: transferências entre contas próprias podem estar somadas nas entradas e saídas.`;
  }
}
