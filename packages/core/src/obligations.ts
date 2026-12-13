import { type CivilDate, addDays, isCivilDate } from "./competence";
import { type LoanInput, isLoanSettled } from "./loans";
import { type Cents, assertCents, sumCents } from "./money";

/**
 * Obrigações próximas (RN-28): faturas de cartão (SPEC-115) e parcelas de
 * empréstimo (SPEC-116). Tudo é comparação de datas civis
 * `AAAA-MM-DD` em America/Sao_Paulo, recebidas por parâmetro: nunca `Date`.
 */

/** Origem da obrigação: fatura de cartão ou parcela de empréstimo. */
export type ObligationSource = "credit_card" | "loan";

export type Obligation = {
  source: ObligationSource;
  /** Valor devido, nunca negativo; `null` = valor não informado. */
  amountCents: Cents | null;
  /** Vencimento; `null` = sem data. */
  dueDate: CivilDate | null;
  /**
   * O recurso de origem está desatualizado (sincronizado há mais de 7 dias ou
   * com a última coleta não autorizada ou com falha). Vencida ou próxima, fica
   * fora da soma e deixa as obrigações incompletas, como o caixa antigo de
   * RN-26 fica fora do aporte. Ausente = atualizado.
   */
  outdated?: boolean;
};

/**
 * Estado pelo vencimento: vencida, próxima (até o horizonte), futura, sem data
 * e quitada (data passada sem nada devido, que não conta como vencida).
 */
export type ObligationState =
  "overdue" | "upcoming" | "future" | "no_date" | "settled";

/** Horizonte das obrigações próximas, em dias (RN-28, ADR 0011). */
export const OBLIGATION_HORIZON_DAYS = 30;

function assertCivilDate(value: string, field: string): void {
  if (!isCivilDate(value)) {
    throw new RangeError(`data inválida: ${field}`);
  }
}

function assertObligation(obligation: Obligation): void {
  if (obligation.amountCents !== null) {
    assertCents(obligation.amountCents);
    if (obligation.amountCents < 0) {
      throw new RangeError("valor negativo: amountCents");
    }
  }
  if (obligation.dueDate !== null) {
    assertCivilDate(obligation.dueDate, "dueDate");
  }
}

/** RN-28: estado de uma obrigação na data civil `today`. */
export function classifyObligation(
  obligation: Obligation,
  today: CivilDate,
): ObligationState {
  assertCivilDate(today, "today");
  assertObligation(obligation);
  const { dueDate, amountCents } = obligation;
  if (dueDate === null) return "no_date";
  // Datas civis `AAAA-MM-DD` válidas comparam bem como texto.
  if (dueDate < today) return amountCents === 0 ? "settled" : "overdue";
  if (dueDate <= addDays(today, OBLIGATION_HORIZON_DAYS)) return "upcoming";
  return "future";
}

function isDue(state: ObligationState): boolean {
  return state === "overdue" || state === "upcoming";
}

/**
 * RN-28: soma das vencidas e próximas com valor informado e de recurso
 * atualizado. Lista vazia dá 0.
 */
export function dueObligationsTotal(
  obligations: readonly Obligation[],
  today: CivilDate,
): Cents {
  assertCivilDate(today, "today");
  const amounts: Cents[] = [];
  for (const obligation of obligations) {
    if (!isDue(classifyObligation(obligation, today))) continue;
    if (obligation.outdated === true) continue;
    if (obligation.amountCents !== null) amounts.push(obligation.amountCents);
  }
  return sumCents(amounts);
}

/**
 * RN-28/RN-30: alguma obrigação vencida ou próxima está sem valor ou vem de um
 * recurso desatualizado.
 */
export function dueObligationsIncomplete(
  obligations: readonly Obligation[],
  today: CivilDate,
): boolean {
  assertCivilDate(today, "today");
  return obligations.some(
    (obligation) =>
      isDue(classifyObligation(obligation, today)) &&
      (obligation.amountCents === null || obligation.outdated === true),
  );
}

/**
 * RN-28: a próxima parcela do empréstimo como obrigação. Empréstimo quitado não
 * é obrigação (`null`). Parcela sem vencimento fica "sem data" e parcela sem
 * valor entra com `amountCents: null` (sinalizada por `dueObligationsIncomplete`).
 */
export function loanObligation(loan: LoanInput): Obligation | null {
  if (isLoanSettled(loan)) return null;
  return {
    source: "loan",
    amountCents: loan.installmentCents,
    dueDate: loan.nextDueDate,
  };
}
