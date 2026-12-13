import { type Cents, assertCents } from "./money";

/**
 * Caixa disponível (RN-26): soma dos saldos das contas de depósito à vista
 * (conta corrente e conta de pagamento) sincronizadas, com a data da conta mais
 * antiga e o aviso de saldo antigo. Função pura: `now` entra por parâmetro.
 */

/** Conta lida pelo caixa, já em centavos (ADR 0007). */
export type CashAccount = {
  kind: "deposit" | "credit_card";
  subtype: string | null;
  balanceCents: Cents | null;
  availableBalanceCents: Cents | null;
  observedAt: Date;
};

export type AvailableCash = {
  /** Soma com sinal das contas que entraram, nunca abaixo de zero. */
  totalCents: Cents;
  /** Menor `observedAt` entre as contas que entraram; `null` sem conta. */
  oldestObservedAt: Date | null;
  /** `true` quando a conta mais antiga passou de 7 dias. */
  stale: boolean;
  /** Quantas contas entraram no total. */
  accounts: number;
};

/** Limite de dado antigo: mais de 7 dias (igual a RN-14), inclusivo. */
export const STALE_AFTER_DAYS = 7;
const STALE_AFTER_MS = STALE_AFTER_DAYS * 24 * 60 * 60 * 1000;

/**
 * RN-26/RN-28: dado da origem em `observedAt` é antigo em `now` quando passou
 * de 7 dias (exatamente 7 dias ainda vale).
 */
export function isStaleObservation(observedAt: Date, now: Date): boolean {
  assertDate(observedAt, "observedAt");
  assertDate(now, "now");
  return now.getTime() - observedAt.getTime() > STALE_AFTER_MS;
}

/**
 * Subtipos que entram no caixa. A conta de pagamento chega como conta corrente;
 * subtipo ausente entra porque não se sabe que é poupança. Poupança fica fora.
 */
const CASH_SUBTYPES: ReadonlySet<string | null> = new Set([
  "CHECKING_ACCOUNT",
  null,
]);

function assertDate(value: Date, field: string): void {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
    throw new RangeError(`data inválida: ${field}`);
  }
}

function assertOptionalCents(value: Cents | null): void {
  if (value !== null) assertCents(value);
}

/** RN-26: caixa disponível das contas sincronizadas. */
export function availableCash(
  accounts: readonly CashAccount[],
  now: Date,
): AvailableCash {
  assertDate(now, "now");
  let sum = 0;
  let oldest: Date | null = null;
  let counted = 0;
  for (const account of accounts) {
    assertOptionalCents(account.balanceCents);
    assertOptionalCents(account.availableBalanceCents);
    assertDate(account.observedAt, "observedAt");
    if (account.kind !== "deposit") continue;
    if (!CASH_SUBTYPES.has(account.subtype)) continue;
    const value = account.availableBalanceCents ?? account.balanceCents;
    if (value === null) continue;
    sum += value;
    assertCents(sum);
    counted += 1;
    if (oldest === null || account.observedAt.getTime() < oldest.getTime()) {
      oldest = account.observedAt;
    }
  }
  const stale =
    oldest !== null && now.getTime() - oldest.getTime() > STALE_AFTER_MS;
  return {
    totalCents: Math.max(0, sum),
    oldestObservedAt: oldest,
    stale,
    accounts: counted,
  };
}
