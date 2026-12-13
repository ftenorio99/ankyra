import {
  type CivilDate,
  type Competence,
  competenceFromDate,
  parseCompetence,
} from "./competence";
import { type Cents, assertCents } from "./money";

/**
 * Fluxo de caixa do mês (RN-29): entradas e saídas das contas de depósito por
 * competência. Só as transações lançadas contam; pendentes, canceladas,
 * recusadas e as transferências entre contas do próprio usuário (quando a
 * instituição as identifica) ficam de fora. Compras no cartão nunca chegam
 * aqui: o pagamento da fatura já é a saída da conta.
 *
 * Função pura: a data de cada transação chega como data civil de São Paulo;
 * nada de `Date`, relógio ou fuso.
 */

/** Transação de conta de depósito, só com o que a regra usa. */
export type CashFlowTransaction = {
  /** Status da origem (`POSTED`, `PENDING` ou outro texto). */
  status: string;
  direction: "inflow" | "outflow";
  /** Valor absoluto, nunca negativo. */
  amountCents: Cents;
  /** Data civil em America/Sao_Paulo. */
  date: CivilDate;
  /** Transferência entre contas do próprio usuário. */
  ownTransfer: boolean;
};

/** Entradas e saídas de uma competência (de uma conta ou de várias). */
export type CashFlowTotals = {
  inflowCents: Cents;
  outflowCents: Cents;
};

/** Resultado do mês: entradas, saídas e resultado (pode ser negativo). */
export type MonthCashFlow = CashFlowTotals & { resultCents: Cents };

/** Único status que conta: lançada. */
const POSTED = "POSTED";

function assertNonNegativeCents(value: number): void {
  assertCents(value);
  if (value < 0) {
    throw new RangeError(`valor negativo: ${String(value)}`);
  }
}

/**
 * RN-29: a transação conta no fluxo só quando está lançada e não é
 * transferência entre contas do próprio usuário.
 */
export function countsInCashFlow(transaction: CashFlowTransaction): boolean {
  return transaction.status === POSTED && !transaction.ownTransfer;
}

/**
 * RN-29: entradas e saídas por competência pedida, pela data civil. Transações
 * que não contam ou fora das competências pedidas são ignoradas; toda
 * competência pedida aparece, com zeros quando não há transação.
 */
export function cashFlowByCompetence(
  transactions: readonly CashFlowTransaction[],
  competences: readonly Competence[],
): Record<Competence, CashFlowTotals> {
  const result: Record<Competence, CashFlowTotals> = {};
  for (const competence of competences) {
    result[parseCompetence(competence)] = { inflowCents: 0, outflowCents: 0 };
  }
  for (const transaction of transactions) {
    assertNonNegativeCents(transaction.amountCents);
    const competence = competenceFromDate(transaction.date);
    if (!countsInCashFlow(transaction)) continue;
    const totals = result[competence];
    if (totals === undefined) continue;
    if (transaction.direction === "inflow") {
      totals.inflowCents += transaction.amountCents;
      assertCents(totals.inflowCents);
    } else {
      totals.outflowCents += transaction.amountCents;
      assertCents(totals.outflowCents);
    }
  }
  return result;
}

/**
 * RN-29: soma os totais de várias contas numa competência e calcula o
 * resultado (entradas − saídas). Lista vazia dá zeros.
 */
export function monthCashFlow(
  totals: readonly CashFlowTotals[],
): MonthCashFlow {
  let inflowCents = 0;
  let outflowCents = 0;
  for (const item of totals) {
    assertNonNegativeCents(item.inflowCents);
    assertNonNegativeCents(item.outflowCents);
    inflowCents += item.inflowCents;
    outflowCents += item.outflowCents;
    assertCents(inflowCents);
    assertCents(outflowCents);
  }
  return {
    inflowCents,
    outflowCents,
    resultCents: inflowCents - outflowCents,
  };
}
