import type { CivilDate } from "./competence";
import { type Cents, assertCents } from "./money";
import {
  type Obligation,
  type ObligationState,
  classifyObligation,
} from "./obligations";

/**
 * Cartões de crédito (RF-71, RN-28): fatura aberta, limite, uso do limite e
 * estado do vencimento. Sem ponto flutuante: o uso sai em pontos-base inteiros.
 */

export type CreditCard = {
  /** Saldo do cartão, com sinal: positivo é devido, negativo é crédito. */
  balanceCents: Cents | null;
  creditLimitCents: Cents | null;
  dueDate: CivilDate | null;
};

export type CreditCardSummary = {
  /** Fatura aberta, nunca negativa; `null` = não informada. */
  openBillCents: Cents | null;
  creditLimitCents: Cents | null;
  /** Uso do limite em pontos-base (8000 = 80,00%), arredondado para baixo. */
  usageBasisPoints: number | null;
  dueDate: CivilDate | null;
  state: ObligationState;
};

function openBill(card: CreditCard): Cents | null {
  if (card.balanceCents === null) return null;
  assertCents(card.balanceCents);
  return Math.max(0, card.balanceCents);
}

/**
 * A fatura aberta como obrigação (RN-28). Fatura zerada não é obrigação
 * (`null`); fatura não informada é, com valor `null`.
 */
export function creditCardObligation(card: CreditCard): Obligation | null {
  const amountCents = openBill(card);
  if (amountCents === 0) return null;
  return { source: "credit_card", amountCents, dueDate: card.dueDate };
}

/** RF-71/RN-28: resumo de um cartão na data civil `today`. */
export function summarizeCreditCard(
  card: CreditCard,
  today: CivilDate,
): CreditCardSummary {
  const openBillCents = openBill(card);
  const { creditLimitCents, dueDate } = card;
  if (creditLimitCents !== null) {
    assertCents(creditLimitCents);
    if (creditLimitCents < 0) {
      throw new RangeError("valor negativo: creditLimitCents");
    }
  }
  const usageBasisPoints =
    openBillCents === null || creditLimitCents === null || creditLimitCents === 0
      ? null
      : Number(
          (BigInt(openBillCents) * 10_000n) / BigInt(creditLimitCents),
        );
  const state = classifyObligation(
    creditCardObligation(card) ?? {
      source: "credit_card",
      amountCents: 0,
      dueDate,
    },
    today,
  );
  return { openBillCents, creditLimitCents, usageBasisPoints, dueDate, state };
}
