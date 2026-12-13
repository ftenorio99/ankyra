import { type Cents, assertCents } from "./money";

/**
 * Aporte sugerido pelo saldo (RN-27): caixa disponível menos a reserva e as
 * obrigações próximas, nunca abaixo de zero e arredondado para baixo ao real
 * inteiro. É só uma conveniência: o cálculo das ordens recebe o valor do campo.
 * Função pura, sem datas: o frescor do caixa (RN-26) é decidido antes.
 */

export type SuggestedContributionInput = {
  /** Caixa disponível de RN-26, nunca negativo. */
  availableCashCents: Cents;
  /** Reserva das preferências, nunca negativa. */
  reserveCents: Cents;
  /** Obrigações próximas de RN-28; `null` quando não há dados de obrigações. */
  dueObligationsCents: Cents | null;
};

export type SuggestedContribution = {
  /** Valor sugerido em centavos, múltiplo de 100 e nunca negativo. */
  cents: Cents;
  /** `true` quando as obrigações entraram na conta (inclusive valendo zero). */
  obligationsConsidered: boolean;
};

const CENTS_PER_REAL = 100;

function assertNonNegativeCents(value: number, field: string): void {
  assertCents(value);
  if (value < 0) throw new RangeError(`valor negativo: ${field}`);
}

/** RN-27: aporte sugerido a partir do caixa, da reserva e das obrigações. */
export function suggestedContribution(
  input: SuggestedContributionInput,
): SuggestedContribution {
  const { availableCashCents, reserveCents, dueObligationsCents } = input;
  assertNonNegativeCents(availableCashCents, "availableCashCents");
  assertNonNegativeCents(reserveCents, "reserveCents");
  if (dueObligationsCents !== null) {
    assertNonNegativeCents(dueObligationsCents, "dueObligationsCents");
  }
  const raw = availableCashCents - reserveCents - (dueObligationsCents ?? 0);
  const floored =
    Math.floor(Math.max(0, raw) / CENTS_PER_REAL) * CENTS_PER_REAL;
  return {
    cents: floored,
    obligationsConsidered: dueObligationsCents !== null,
  };
}
