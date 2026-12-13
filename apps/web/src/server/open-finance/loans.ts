import { isCivilDate, nextInstallmentDueDate } from "@ankyra/core";
import type { PluggyResource } from "./client";
import { centsFrom } from "./money";
import { nestedResource, resourceString } from "./resource-sync";

/**
 * Normalização dos empréstimos do agregador (SPEC-116). Só os campos que as
 * regras usam: nome do produto, saldo devedor, parcela, taxa anual, próximo
 * vencimento e vencimento final. Nunca `contractNumber`, `ipocCode`,
 * `cnpjConsignee`, garantias nem tarifas (minimização). A Pluggy não informa a
 * parcela nem o próximo vencimento: os dois são derivados de campos
 * documentados e, na dúvida, ficam nulos (o empréstimo aparece incompleto).
 */

/** Empréstimo a gravar, já em centavos (ADR 0007). */
export type LoanValues = {
  sourceLoanId: string;
  productName: string;
  outstandingBalanceCents: number | null;
  installmentCents: number | null;
  /** Taxa anual pré-fixada em fração (`0.6` = 60% a.a.). */
  interestRate: number | null;
  /** `AAAA-MM-DD`. */
  nextDueDate: string | null;
  /** `AAAA-MM-DD`. */
  maturityDate: string | null;
  currencyCode: string;
  observedAt: Date;
};

/** Cheque especial: já está no saldo negativo da conta (RN-26). */
const OVERDRAFT_KIND = "UNARRANGED_ACCOUNT_OVERDRAFT";

const BRL = "BRL";
const CURRENCY_CODE = /^[A-Z]{3}$/;

// Uma sequência de 4 ou mais dígitos pode ser número de contrato.
const LOOKS_LIKE_NUMBER = /\d{4,}/;

const ANNUAL_PERIODICITY = new Set(["YEARLY", "AA"]);

/** Nome do produto, nunca o número do contrato: cai no rótulo fixo. */
function productName(resource: PluggyResource): string {
  const raw = resourceString(resource, "productName")?.trim() ?? "";
  if (raw !== "" && !LOOKS_LIKE_NUMBER.test(raw)) return raw;
  return resourceString(resource, "kind") === "FINANCING"
    ? "Financiamento"
    : "Empréstimo";
}

/**
 * Data de calendário pelos 10 primeiros caracteres (`2028-01-15` ou
 * `2028-01-15T00:00:00.000Z`), sem converter fuso: a meia-noite UTC voltaria um
 * dia em America/Sao_Paulo. Malformada dá `null`.
 */
export function loanCivilDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const date = value.trim().slice(0, 10);
  return isCivilDate(date) ? date : null;
}

function integerOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value)
    ? value
    : null;
}

function currencyOf(value: unknown): string {
  return typeof value === "string" ? value.trim().toUpperCase() : "";
}

/** Taxa anual pré-fixada do primeiro item anual de `interestRates`. */
function annualRate(resource: PluggyResource): number | null {
  const rates = resource.interestRates;
  if (!Array.isArray(rates)) return null;
  for (const entry of rates) {
    if (entry === null || typeof entry !== "object") continue;
    const rate = entry as PluggyResource;
    const periodicity = resourceString(rate, "taxPeriodicity");
    if (!periodicity || !ANNUAL_PERIODICITY.has(periodicity)) continue;
    const value = rate.preFixedRate;
    if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
      return value;
    }
  }
  return null;
}

/**
 * Parcela = `paidAmount` do pagamento regular (`isOverParcelPayment === false`)
 * mais recente, em BRL (ou sem moeda, herdando a do empréstimo). Empate no mesmo
 * dia fica com o primeiro da lista. `paidAmount` zero vira `null` (parcela
 * ausente, RN-30). `undefined` = valor malformado (rejeita).
 */
function lastRegularPayment(
  resource: PluggyResource,
): number | null | undefined {
  const releases = nestedResource(resource, "payments").releases;
  if (!Array.isArray(releases)) return null;
  let chosen: { date: string; amount: unknown } | null = null;
  for (const entry of releases) {
    if (entry === null || typeof entry !== "object") continue;
    const release = entry as PluggyResource;
    if (release.isOverParcelPayment !== false) continue;
    const date = loanCivilDate(release.paidDate);
    if (date === null) continue;
    const currency = release.currencyCode;
    if (currency !== undefined && currency !== null) {
      if (currencyOf(currency) !== BRL) continue;
    }
    if (chosen === null || date > chosen.date) {
      chosen = { date, amount: release.paidAmount };
    }
  }
  if (chosen === null) return null;
  const cents = centsFrom(chosen.amount);
  if (!cents.ok) return undefined;
  // Pagamento regular zerado não é parcela: fica ausente (empréstimo incompleto).
  return cents.cents === 0 ? null : cents.cents;
}

/**
 * Normaliza um empréstimo da Pluggy. `null` = rejeitado (sem `id`, moeda
 * ausente ou inválida, saldo devedor ou parcela negativos, malformados ou com
 * overflow); `"ignored"` = cheque especial, fora do escopo. Campo ausente não
 * rejeita: deixa o valor nulo e o empréstimo incompleto (RN-30).
 */
export function normalizeLoan(
  resource: PluggyResource,
  observedAt: Date,
): LoanValues | null | "ignored" {
  const sourceLoanId = resourceString(resource, "id");
  if (!sourceLoanId) return null;
  if (resourceString(resource, "kind") === OVERDRAFT_KIND) return "ignored";

  const currencyCode = currencyOf(resource.currencyCode);
  if (!CURRENCY_CODE.test(currencyCode)) return null;

  let outstandingBalanceCents: number | null = null;
  let installmentCents: number | null = null;
  if (currencyCode === BRL) {
    const balance = centsFrom(
      nestedResource(resource, "payments").contractOutstandingBalance,
    );
    if (!balance.ok) return null;
    outstandingBalanceCents = balance.cents;
    const installment = lastRegularPayment(resource);
    if (installment === undefined) return null;
    installmentCents = installment;
  }

  const maturityDate = loanCivilDate(resource.dueDate);
  const installments = nestedResource(resource, "installments");
  const nextDueDate = nextInstallmentDueDate({
    firstInstallmentDueDate: loanCivilDate(resource.firstInstallmentDueDate),
    periodicity: resourceString(resource, "installmentPeriodicity"),
    paidInstallments: integerOrNull(installments.paidInstallments),
    totalInstallments: integerOrNull(installments.totalNumberOfInstallments),
    totalInstallmentsType: resourceString(
      installments,
      "typeNumberOfInstallments",
    ),
    maturityDate,
  });

  return {
    sourceLoanId,
    productName: productName(resource),
    outstandingBalanceCents,
    installmentCents,
    interestRate: annualRate(resource),
    nextDueDate,
    maturityDate,
    currencyCode,
    observedAt,
  };
}
