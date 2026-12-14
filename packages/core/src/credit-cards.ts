import { type CivilDate, isCivilDate } from "./competence";
import { type Cents, assertCents, sumCents } from "./money";
import {
  type Obligation,
  type ObligationState,
  classifyObligation,
} from "./obligations";

/**
 * Cartões de crédito (RF-71, RN-28): limite usado, uso do limite, fatura a
 * vencer e estado do vencimento. Sem ponto flutuante: o uso sai em pontos-base
 * inteiros.
 *
 * No Open Finance, o saldo (`balance`) da conta de cartão é o **limite usado**,
 * que inclui as parcelas futuras de compras parceladas: não é a fatura. A
 * fatura vem das faturas fechadas do cartão (`GET /bills` na Pluggy), que só
 * trazem ciclos já fechados. A fatura do ciclo corrente (aberta) não é estimada.
 */

/** Um pagamento registrado numa fatura. */
export type CreditCardBillPayment = {
  /** Valor pago, nunca negativo; `null` = não informado (não conta). */
  amountCents: Cents | null;
  /** Data do pagamento; `null` = sem data (não conta). */
  paymentDate: CivilDate | null;
};

/** Uma fatura fechada, como chega do agregador, já em centavos. */
export type CreditCardBillInput = {
  /** Valor total da fatura, com sinal; `null` = não informado (moeda estrangeira). */
  totalCents: Cents | null;
  dueDate: CivilDate;
  /** Data de fechamento do ciclo; `null` = não informada. */
  closingDate: CivilDate | null;
  payments: readonly CreditCardBillPayment[];
};

/** A fatura relevante de um cartão, como é gravada. */
export type CreditCardBill = {
  /** Valor total da fatura, com sinal; `null` = não informado. */
  totalCents: Cents | null;
  /** Pagamentos desta fatura (feitos a partir do fechamento); `null` = não informado. */
  paidCents: Cents | null;
  dueDate: CivilDate;
  closingDate: CivilDate | null;
};

export type CreditCard = {
  /** Saldo da conta de cartão (limite usado), com sinal: negativo é crédito. */
  usedLimitCents: Cents | null;
  creditLimitCents: Cents | null;
  /** Fatura a vencer (a fechada mais relevante); `null` = nenhuma fatura. */
  bill: CreditCardBill | null;
};

export type CreditCardSummary = {
  /** Limite usado, nunca negativo; `null` = não informado. */
  usedLimitCents: Cents | null;
  creditLimitCents: Cents | null;
  /** Uso do limite (limite usado ÷ limite) em pontos-base, arredondado para baixo. */
  usageBasisPoints: number | null;
  /**
   * Valor ainda devido da fatura, nunca negativo; `null` = não informado, sem
   * fatura ou vencida sem pagamento registrado (valor desconhecido).
   */
  billCents: Cents | null;
  /** Valor total da fatura, nunca negativo; `null` = não informado ou sem fatura. */
  billTotalCents: Cents | null;
  /** Vencimento da fatura; `null` = sem fatura. */
  dueDate: CivilDate | null;
  /** Fechamento da fatura; `null` = sem fatura ou não informado. */
  closingDate: CivilDate | null;
  state: ObligationState;
};

function assertCivilDate(value: string, field: string): void {
  if (!isCivilDate(value)) throw new RangeError(`data inválida: ${field}`);
}

function assertNonNegative(value: Cents, field: string): void {
  assertCents(value);
  if (value < 0) throw new RangeError(`valor negativo: ${field}`);
}

/**
 * RN-28: escolhe a fatura relevante de um cartão entre as fechadas. É a de
 * vencimento mais próximo a partir de `today` (inclusive); sem nenhuma a vencer,
 * a de vencimento mais recente. Os pagamentos que contam para ela são os feitos
 * a partir do fechamento dela: os anteriores pagam o ciclo anterior. Lista
 * vazia dá `null`.
 */
export function selectCreditCardBill(
  bills: readonly CreditCardBillInput[],
  today: CivilDate,
): CreditCardBill | null {
  assertCivilDate(today, "today");
  let chosen: CreditCardBillInput | null = null;
  for (const bill of bills) {
    assertCivilDate(bill.dueDate, "dueDate");
    if (bill.closingDate !== null) {
      assertCivilDate(bill.closingDate, "closingDate");
    }
    if (bill.totalCents !== null) assertCents(bill.totalCents);
    if (chosen === null) {
      chosen = bill;
      continue;
    }
    const upcoming = bill.dueDate >= today;
    const chosenUpcoming = chosen.dueDate >= today;
    if (upcoming && !chosenUpcoming) chosen = bill;
    else if (upcoming && chosenUpcoming && bill.dueDate < chosen.dueDate) {
      chosen = bill;
    } else if (!upcoming && !chosenUpcoming && bill.dueDate > chosen.dueDate) {
      chosen = bill;
    }
  }
  if (chosen === null) return null;

  let paidCents: Cents | null = null;
  if (chosen.totalCents !== null) {
    const closingDate = chosen.closingDate;
    const paid: Cents[] = [];
    for (const payment of chosen.payments) {
      if (payment.paymentDate !== null) {
        assertCivilDate(payment.paymentDate, "paymentDate");
      }
      if (payment.amountCents === null) continue;
      assertNonNegative(payment.amountCents, "paymentCents");
      if (
        closingDate !== null &&
        payment.paymentDate !== null &&
        payment.paymentDate >= closingDate
      ) {
        paid.push(payment.amountCents);
      }
    }
    paidCents = sumCents(paid);
  }
  return {
    totalCents: chosen.totalCents,
    paidCents,
    dueDate: chosen.dueDate,
    closingDate: chosen.closingDate,
  };
}

/** Valor ainda devido da fatura: `max(0, total − pago)`; `null` = não informado. */
function billDue(bill: CreditCardBill): Cents | null {
  if (bill.totalCents === null) return null;
  assertCents(bill.totalCents);
  const paid = bill.paidCents ?? 0;
  assertNonNegative(paid, "paidCents");
  return Math.max(0, bill.totalCents - paid);
}

/**
 * A fatura como obrigação na data civil `today` (RN-28). Sem fatura ou com
 * fatura quitada (zerada ou paga), não há obrigação (`null`); fatura de valor
 * não informado é obrigação, com valor `null`.
 *
 * Fatura já vencida (vencimento antes de `today`) sem nenhum pagamento
 * registrado também fica com valor `null` (desconhecido): nos conectores reais
 * o pagamento só aparece quando a fatura seguinte fecha, então a falta de
 * pagamento não prova que a fatura está em aberto. Ela continua vencida, mas
 * fica fora da soma e marca as obrigações como incompletas. Com pagamento
 * parcial registrado, o restante continua devido.
 */
export function creditCardObligation(
  card: CreditCard,
  today: CivilDate,
): Obligation | null {
  assertCivilDate(today, "today");
  if (card.bill === null) return null;
  assertCivilDate(card.bill.dueDate, "dueDate");
  let amountCents = billDue(card.bill);
  if (amountCents === 0) return null;
  const pastDue = card.bill.dueDate < today;
  if (pastDue && (card.bill.paidCents ?? 0) === 0) amountCents = null;
  return { source: "credit_card", amountCents, dueDate: card.bill.dueDate };
}

/** RF-71/RN-28: resumo de um cartão na data civil `today`. */
export function summarizeCreditCard(
  card: CreditCard,
  today: CivilDate,
): CreditCardSummary {
  assertCivilDate(today, "today");
  const { creditLimitCents, bill } = card;
  let usedLimitCents: Cents | null = null;
  if (card.usedLimitCents !== null) {
    assertCents(card.usedLimitCents);
    usedLimitCents = Math.max(0, card.usedLimitCents);
  }
  if (creditLimitCents !== null) {
    assertNonNegative(creditLimitCents, "creditLimitCents");
  }
  const usageBasisPoints =
    usedLimitCents === null ||
    creditLimitCents === null ||
    creditLimitCents === 0
      ? null
      : Number((BigInt(usedLimitCents) * 10_000n) / BigInt(creditLimitCents));

  if (bill === null) {
    return {
      usedLimitCents,
      creditLimitCents,
      usageBasisPoints,
      billCents: null,
      billTotalCents: null,
      dueDate: null,
      closingDate: null,
      state: "no_date",
    };
  }
  const obligation = creditCardObligation(card, today);
  return {
    usedLimitCents,
    creditLimitCents,
    usageBasisPoints,
    // Valor ainda devido, igual ao da obrigação: fatura vencida sem pagamento
    // registrado tem valor desconhecido (`null`).
    billCents: obligation === null ? billDue(bill) : obligation.amountCents,
    billTotalCents:
      bill.totalCents === null ? null : Math.max(0, bill.totalCents),
    dueDate: bill.dueDate,
    closingDate: bill.closingDate,
    // Fatura quitada (zerada ou paga) é `settled`, vencida ou não.
    state:
      obligation === null ? "settled" : classifyObligation(obligation, today),
  };
}
