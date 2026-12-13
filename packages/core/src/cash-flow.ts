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
 * instituição as identifica pela categoria `04000000` "mesma titularidade" ou
 * uma filha dela) ficam de fora. Compras no cartão nunca chegam aqui: o
 * pagamento da fatura (`05100000`) já é a saída da conta e continua contando.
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
  /**
   * Código da categoria do enriquecimento da Pluggy (ex.: `04020000`);
   * `null` = a transação veio sem categoria.
   */
  categoryId: string | null;
};

/** Entradas e saídas de uma competência (de uma conta ou de várias). */
export type CashFlowTotals = {
  inflowCents: Cents;
  outflowCents: Cents;
};

/**
 * Cobertura de categoria das transações lançadas de uma competência: quantas
 * lançadas houve e quantas vieram sem `categoryId`. Sem categoria, uma
 * transferência entre contas próprias não é reconhecida e infla o fluxo.
 */
export type CategoryCoverage = {
  postedCount: number;
  uncategorizedCount: number;
};

/** Totais de uma competência com a cobertura de categoria. */
export type CompetenceCashFlow = CashFlowTotals & CategoryCoverage;

/** Cobertura somada de várias contas, com o indicador de categorias ausentes. */
export type MonthCategoryCoverage = CategoryCoverage & {
  /** Todas ou a maioria (mais da metade) das lançadas vieram sem categoria. */
  categoriesUnavailable: boolean;
};

/**
 * Grupo "Same person transfer" (transferência de mesma titularidade) da árvore
 * de categorias da Pluggy: `04000000` e as filhas `04010000` (dinheiro),
 * `04020000` (PIX) e `04030000` (TED). Transferências para terceiros ficam em
 * `05090000` e o pagamento de fatura em `05100000`, fora deste grupo.
 */
export const OWN_TRANSFER_CATEGORY_GROUP = "04";

const OWN_TRANSFER_CATEGORY = /^04[0-9]{6}$/;

/** RN-29: a categoria é de transferência entre contas do mesmo titular. */
export function isOwnTransferCategory(categoryId: string | null): boolean {
  return categoryId !== null && OWN_TRANSFER_CATEGORY.test(categoryId);
}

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

function assertCount(value: number, field: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`contagem inválida: ${field}`);
  }
}

/**
 * RN-29: a transação conta no fluxo só quando está lançada e não é
 * transferência entre contas do próprio usuário (categoria do grupo `04`).
 */
export function countsInCashFlow(transaction: CashFlowTransaction): boolean {
  return (
    transaction.status === POSTED &&
    !isOwnTransferCategory(transaction.categoryId)
  );
}

/**
 * RN-29: entradas e saídas por competência pedida, pela data civil, com a
 * contagem das lançadas e das lançadas sem categoria. Transações que não contam
 * ou fora das competências pedidas são ignoradas; toda competência pedida
 * aparece, com zeros quando não há transação.
 */
export function cashFlowByCompetence(
  transactions: readonly CashFlowTransaction[],
  competences: readonly Competence[],
): Record<Competence, CompetenceCashFlow> {
  const result: Record<Competence, CompetenceCashFlow> = {};
  for (const competence of competences) {
    result[parseCompetence(competence)] = {
      inflowCents: 0,
      outflowCents: 0,
      postedCount: 0,
      uncategorizedCount: 0,
    };
  }
  for (const transaction of transactions) {
    assertNonNegativeCents(transaction.amountCents);
    const competence = competenceFromDate(transaction.date);
    const totals = result[competence];
    if (totals === undefined) continue;
    // A cobertura de categoria olha todas as lançadas, inclusive as
    // transferências próprias (que, por definição, têm categoria).
    if (transaction.status === POSTED) {
      totals.postedCount += 1;
      if (transaction.categoryId === null) totals.uncategorizedCount += 1;
    }
    if (!countsInCashFlow(transaction)) continue;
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

/**
 * RN-29: soma a cobertura de categoria de várias contas numa competência.
 * `categoriesUnavailable` é verdadeiro quando há lançadas e mais da metade
 * veio sem categoria: o enriquecimento parou ou não está contratado, e as
 * transferências entre contas próprias não são reconhecidas. Lista vazia dá
 * zeros e `false`.
 */
export function monthCategoryCoverage(
  items: readonly CategoryCoverage[],
): MonthCategoryCoverage {
  let postedCount = 0;
  let uncategorizedCount = 0;
  for (const item of items) {
    assertCount(item.postedCount, "postedCount");
    assertCount(item.uncategorizedCount, "uncategorizedCount");
    if (item.uncategorizedCount > item.postedCount) {
      throw new RangeError("contagem inválida: uncategorizedCount");
    }
    postedCount += item.postedCount;
    uncategorizedCount += item.uncategorizedCount;
  }
  assertCount(postedCount, "postedCount");
  return {
    postedCount,
    uncategorizedCount,
    categoriesUnavailable:
      postedCount > 0 && uncategorizedCount * 2 > postedCount,
  };
}
