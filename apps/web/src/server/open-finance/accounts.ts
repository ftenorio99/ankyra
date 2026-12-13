import {
  type CreditCardBill,
  type CreditCardBillInput,
  selectCreditCardBill,
} from "@ankyra/core";
import type { PluggyBill, PluggyResource } from "./client";
import { centsFrom, convertAccountMoney, signedCentsFrom } from "./money";
import {
  type SyncedResource,
  nestedResource,
  resourceString,
} from "./resource-sync";

/**
 * Normalização das contas do agregador (SPEC-113). Só os campos que as regras
 * usam: nunca o número da conta, agência, CPF/CNPJ nem titular (minimização).
 */

export type AccountKind = "deposit" | "credit_card";

/** Conta a gravar, já em centavos (ADR 0007). */
export type AccountValues = {
  sourceAccountId: string;
  kind: AccountKind;
  subtype: string | null;
  name: string;
  /** Depósito: saldo contábil; cartão: limite usado (não é a fatura). Com sinal. */
  balanceCents: number | null;
  /** Só depósito: saldo disponível. Com sinal. */
  availableBalanceCents: number | null;
  /** Só cartão. */
  creditLimitCents: number | null;
  /** Só cartão: `creditData.balanceDueDate` (ciclo já fechado), `AAAA-MM-DD`. */
  balanceDueDate: string | null;
  /** Só cartão: a fatura relevante de `GET /bills` (SPEC-115); `null` = nenhuma. */
  bill: CreditCardBill | null;
  currencyCode: string;
  observedAt: Date;
};

const KIND_BY_TYPE: Record<string, AccountKind> = {
  BANK: "deposit",
  CREDIT: "credit_card",
};

const SUBTYPE_LABEL: Record<string, string> = {
  CHECKING_ACCOUNT: "Conta corrente",
  SAVINGS_ACCOUNT: "Conta poupança",
  CREDIT_CARD: "Cartão de crédito",
};

/**
 * Recurso com estado próprio de cada tipo de conta (SPEC-115): as contas de
 * depósito são o produto `ACCOUNTS` e os cartões, `CREDIT_CARDS`.
 */
export const ACCOUNT_KIND_RESOURCE = {
  deposit: "accounts",
  credit_card: "credit_cards",
} as const satisfies Record<AccountKind, SyncedResource>;

/** Recurso de uma conta da Pluggy pelo `type`; tipo desconhecido dá `null`. */
export function accountResource(
  resource: PluggyResource,
): SyncedResource | null {
  const type = resourceString(resource, "type");
  const kind = type ? KIND_BY_TYPE[type] : undefined;
  return kind ? ACCOUNT_KIND_RESOURCE[kind] : null;
}

// Uma sequência de 4 ou mais dígitos pode ser número de conta ou de cartão.
const LOOKS_LIKE_NUMBER = /\d{4,}/;

/** Nome do produto, nunca o número: cai no rótulo do subtipo quando suspeito. */
function accountName(resource: PluggyResource, subtype: string | null): string {
  const raw = resourceString(resource, "marketingName", "name")?.trim() ?? "";
  if (raw !== "" && !LOOKS_LIKE_NUMBER.test(raw)) return raw;
  return (subtype && SUBTYPE_LABEL[subtype]) || "Conta";
}

/**
 * Data civil `AAAA-MM-DD` válida (aceita o sufixo de horário); senão `null`.
 * Lê só a parte da data, sem converter fuso: a Pluggy manda `T00:00:00.000Z` nos
 * conectores reais e `T03:00:00.000Z` no sandbox, e a data é a mesma.
 */
export function civilDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})(T.*)?$/.exec(value.trim());
  if (!match) return null;
  const [, y, m, d] = match;
  const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  if (
    date.getUTCFullYear() !== Number(y) ||
    date.getUTCMonth() !== Number(m) - 1 ||
    date.getUTCDate() !== Number(d)
  ) {
    return null;
  }
  return `${y}-${m}-${d}`;
}

/**
 * Normaliza uma conta da Pluggy; `null` = rejeitada (sem `id`, tipo
 * desconhecido, moeda ausente ou inválida, valor malformado, limite negativo,
 * conta de depósito em BRL sem `balance` nem `closingBalance`).
 * Na conta de depósito, o disponível vem de `balance` e o contábil de
 * `bankData.closingBalance ?? balance`; `automaticallyInvestedBalance` não é
 * lido. No cartão, `balance` é o limite usado (inclui parcelas futuras), não a
 * fatura: a fatura vem de `GET /bills` (`withBill`).
 */
export function normalizeAccount(
  resource: PluggyResource,
  observedAt: Date,
): AccountValues | null {
  const sourceAccountId = resourceString(resource, "id");
  if (!sourceAccountId) return null;
  const type = resourceString(resource, "type");
  const kind = type ? KIND_BY_TYPE[type] : undefined;
  if (!kind) return null;
  const money = convertAccountMoney(resource, kind);
  if (money.rejected) return null;

  const subtype = resourceString(resource, "subtype");
  const currencyCode = String(resource.currencyCode).trim().toUpperCase();
  // Conta de depósito em BRL sem saldo algum (`balance` e `closingBalance`
  // nulos) sumiria do caixa sem aviso: é rejeitada, e a coleta vira `failed`
  // com o último conjunto válido preservado.
  if (
    kind === "deposit" &&
    currencyCode === "BRL" &&
    money.balanceCents === null &&
    money.closingBalanceCents === null
  ) {
    return null;
  }
  const base = {
    sourceAccountId,
    kind,
    subtype,
    name: accountName(resource, subtype),
    currencyCode,
    observedAt,
  };

  if (kind === "deposit") {
    return {
      ...base,
      balanceCents: money.closingBalanceCents ?? money.balanceCents,
      availableBalanceCents: money.balanceCents,
      creditLimitCents: null,
      balanceDueDate: null,
      bill: null,
    };
  }
  return {
    ...base,
    balanceCents: money.balanceCents,
    availableBalanceCents: null,
    creditLimitCents: money.creditLimitCents,
    balanceDueDate: civilDate(
      nestedResource(resource, "creditData").balanceDueDate,
    ),
    bill: null,
  };
}

/** Fatura recusada: a coleta dos cartões vira `failed`, sem trocar o conjunto. */
export class BillRejectedError extends Error {
  constructor() {
    super("fatura de cartão recusada");
    this.name = "BillRejectedError";
  }
}

const CURRENCY_CODE = /^[A-Z]{3}$/;

/**
 * Normaliza uma fatura da Pluggy (SPEC-115). Lança `BillRejectedError` (sem dados
 * da fatura na mensagem) com vencimento ausente ou inválido, fechamento
 * inválido, moeda inválida ou valor malformado. Moeda estrangeira válida deixa
 * os valores nulos (valor não informado), como nas contas.
 */
export function normalizeBill(
  bill: PluggyBill,
  cardCurrency: string,
): CreditCardBillInput {
  const dueDate = civilDate(bill.dueDate);
  if (dueDate === null) throw new BillRejectedError();
  const closingDate =
    bill.billClosingDate === null || bill.billClosingDate === undefined
      ? null
      : civilDate(bill.billClosingDate);
  if (bill.billClosingDate && closingDate === null) {
    throw new BillRejectedError();
  }
  const currency = (bill.totalAmountCurrencyCode ?? cardCurrency)
    .trim()
    .toUpperCase();
  if (!CURRENCY_CODE.test(currency)) throw new BillRejectedError();
  if (currency !== "BRL") {
    return { totalCents: null, dueDate, closingDate, payments: [] };
  }
  const total = signedCentsFrom(bill.totalAmount);
  if (!total.ok) throw new BillRejectedError();
  const payments = (bill.payments ?? []).map((payment) => {
    const paymentCurrency = (payment.currencyCode ?? currency)
      .trim()
      .toUpperCase();
    const amount = centsFrom(payment.amount);
    if (!amount.ok) throw new BillRejectedError();
    return {
      amountCents: paymentCurrency === "BRL" ? amount.cents : null,
      paymentDate: civilDate(payment.paymentDate),
    };
  });
  return { totalCents: total.cents, dueDate, closingDate, payments };
}

/**
 * O cartão com a fatura relevante (RN-28) escolhida entre as faturas da Pluggy,
 * na data civil `today`. Lança `BillRejectedError` com uma fatura recusada.
 */
export function withBill(
  card: AccountValues,
  bills: readonly PluggyBill[],
  today: string,
): AccountValues {
  const inputs = bills.map((bill) => normalizeBill(bill, card.currencyCode));
  return { ...card, bill: selectCreditCardBill(inputs, today) };
}
