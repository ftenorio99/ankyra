import type { PluggyResource } from "./client";
import { convertAccountMoney } from "./money";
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
  /** Depósito: saldo contábil; cartão: fatura aberta. Com sinal. */
  balanceCents: number | null;
  /** Só depósito: saldo disponível. Com sinal. */
  availableBalanceCents: number | null;
  /** Só cartão. */
  creditLimitCents: number | null;
  /** Só cartão: vencimento da fatura, `AAAA-MM-DD`. */
  balanceDueDate: string | null;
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

/** Data civil `AAAA-MM-DD` válida (aceita o sufixo de horário); senão `null`. */
function civilDate(value: unknown): string | null {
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
 * lido. No cartão, `balance` é a fatura aberta.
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
  };
}
