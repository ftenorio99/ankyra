import { type CivilDate, addMonths, isCivilDate, lastDay } from "./competence";
import { type Cents, assertCents, sumCents } from "./money";

/**
 * Empréstimos (RF-72, RN-28, RN-30): próximo vencimento derivado das contagens
 * de parcelas, campos ausentes (empréstimo incompleto) e totais. Só aritmética
 * de calendário e de centavos: nada de relógio nem `Date`.
 */

/** Periodicidades em meses de calendário que o app sabe projetar. */
export type LoanPeriodicity =
  "MONTHLY" | "BIMONTHLY" | "QUARTERLY" | "SEMESTERLY" | "YEARLY";

const PERIOD_MONTHS: Record<LoanPeriodicity, number> = {
  MONTHLY: 1,
  BIMONTHLY: 2,
  QUARTERLY: 3,
  SEMESTERLY: 6,
  YEARLY: 12,
};

function periodMonths(periodicity: string | null): number | null {
  if (periodicity === null) return null;
  return Object.hasOwn(PERIOD_MONTHS, periodicity)
    ? PERIOD_MONTHS[periodicity as LoanPeriodicity]
    : null;
}

function assertCivilDate(value: string, field: string): void {
  if (!isCivilDate(value)) {
    throw new RangeError(`data inválida: ${field}`);
  }
}

/** Soma meses a uma data civil, limitando o dia ao último dia do mês. */
function addMonthsToDate(date: CivilDate, months: number): CivilDate {
  const competence = addMonths(date.slice(0, 7), months);
  const last = lastDay(competence);
  const day = Math.min(Number(date.slice(8, 10)), Number(last.slice(8, 10)));
  return `${competence}-${String(day).padStart(2, "0")}`;
}

export type NextInstallmentInput = {
  firstInstallmentDueDate: CivilDate | null;
  /** Periodicidade da Pluggy; só as de `LoanPeriodicity` são projetadas. */
  periodicity: string | null;
  paidInstallments: number | null;
  totalInstallments: number | null;
  /**
   * Unidade de `totalInstallments` na Pluggy (`typeNumberOfInstallments`:
   * `DAY`, `WEEK`, `MONTH`, `YEAR`, `WITHOUT_TOTAL_PERIOD`). O total só é
   * comparado com as parcelas pagas em `MONTH`, ou sem unidade quando a
   * periodicidade é mensal; com outra unidade, só `maturityDate` limita.
   */
  totalInstallmentsType: string | null;
  maturityDate: CivilDate | null;
};

/** O total de parcelas está na mesma unidade das parcelas pagas? */
function totalCountsInstallments(
  type: string | null,
  periodicity: string | null,
): boolean {
  if (type === null) return periodicity === "MONTHLY";
  return type === "MONTH";
}

/**
 * RN-28: vencimento da próxima parcela não paga, `primeira + pagas × período`
 * em meses de calendário (31/01 + 1 mês = último dia de fevereiro). `null`
 * quando falta dado, a periodicidade não é em meses, todas as parcelas estão
 * pagas (total em `MONTH`, ou sem unidade e mensal) ou a data passa do
 * vencimento final. A data pode estar no passado
 * (parcelas em atraso): quem decide se está vencida é `classifyObligation`.
 */
export function nextInstallmentDueDate(
  input: NextInstallmentInput,
): CivilDate | null {
  const { firstInstallmentDueDate, paidInstallments, totalInstallments } =
    input;
  if (firstInstallmentDueDate !== null) {
    assertCivilDate(firstInstallmentDueDate, "firstInstallmentDueDate");
  }
  if (input.maturityDate !== null) {
    assertCivilDate(input.maturityDate, "maturityDate");
  }
  const months = periodMonths(input.periodicity);
  if (firstInstallmentDueDate === null || months === null) return null;
  if (
    paidInstallments === null ||
    !Number.isSafeInteger(paidInstallments) ||
    paidInstallments < 0
  ) {
    return null;
  }
  if (
    totalInstallments !== null &&
    Number.isSafeInteger(totalInstallments) &&
    totalCountsInstallments(input.totalInstallmentsType, input.periodicity) &&
    paidInstallments >= totalInstallments
  ) {
    return null;
  }
  let next: CivilDate;
  try {
    next = addMonthsToDate(firstInstallmentDueDate, paidInstallments * months);
  } catch {
    // Fora do intervalo de anos do calendário: sem próxima parcela confiável.
    return null;
  }
  if (input.maturityDate !== null && next > input.maturityDate) return null;
  return next;
}

/** Empréstimo como as regras o leem. */
export type LoanInput = {
  outstandingBalanceCents: Cents | null;
  installmentCents: Cents | null;
  nextDueDate: CivilDate | null;
};

/** Campo ausente que torna o empréstimo incompleto (RN-30). */
export type LoanMissingField =
  "outstanding_balance" | "installment" | "next_due_date";

function assertLoan(loan: LoanInput): void {
  for (const [field, value] of [
    ["outstandingBalanceCents", loan.outstandingBalanceCents],
    ["installmentCents", loan.installmentCents],
  ] as const) {
    if (value === null) continue;
    assertCents(value);
    if (value < 0) throw new RangeError(`valor negativo: ${field}`);
  }
  if (loan.nextDueDate !== null)
    assertCivilDate(loan.nextDueDate, "nextDueDate");
}

/** Empréstimo quitado: saldo devedor zero. */
export function isLoanSettled(loan: LoanInput): boolean {
  assertLoan(loan);
  return loan.outstandingBalanceCents === 0;
}

/**
 * RN-30: campos ausentes, na ordem fixa saldo devedor, parcela e próximo
 * vencimento. Empréstimo quitado não tem campo ausente.
 */
export function loanMissingFields(loan: LoanInput): LoanMissingField[] {
  if (isLoanSettled(loan)) return [];
  const missing: LoanMissingField[] = [];
  if (loan.outstandingBalanceCents === null)
    missing.push("outstanding_balance");
  if (loan.installmentCents === null) missing.push("installment");
  if (loan.nextDueDate === null) missing.push("next_due_date");
  return missing;
}

/** RN-30: "Empréstimo com dados incompletos". */
export function isLoanIncomplete(loan: LoanInput): boolean {
  return loanMissingFields(loan).length > 0;
}

export type LoansSummary = {
  count: number;
  incompleteCount: number;
  /** Soma dos saldos devedores; `null` quando algum não foi informado. */
  totalOutstandingCents: Cents | null;
  /** Soma das parcelas dos não quitados; `null` quando alguma falta. */
  totalInstallmentCents: Cents | null;
};

/**
 * RN-30: totais dos empréstimos. Um total só é somado quando todos os
 * empréstimos que entram nele têm o campo; sem empréstimos, os totais são 0.
 */
export function summarizeLoans(loans: readonly LoanInput[]): LoansSummary {
  let incompleteCount = 0;
  const balances: Cents[] = [];
  const installments: Cents[] = [];
  let balanceMissing = false;
  let installmentMissing = false;
  for (const loan of loans) {
    if (isLoanIncomplete(loan)) incompleteCount += 1;
    if (loan.outstandingBalanceCents === null) balanceMissing = true;
    else balances.push(loan.outstandingBalanceCents);
    if (isLoanSettled(loan)) continue;
    if (loan.installmentCents === null) installmentMissing = true;
    else installments.push(loan.installmentCents);
  }
  return {
    count: loans.length,
    incompleteCount,
    totalOutstandingCents: balanceMissing ? null : sumCents(balances),
    totalInstallmentCents: installmentMissing ? null : sumCents(installments),
  };
}
