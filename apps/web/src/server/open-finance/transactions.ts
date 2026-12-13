import {
  type CashFlowTransaction,
  type Competence,
  addDays,
  addMonths,
  competenceFromDate,
  lastDay,
} from "@ankyra/core";
import { civilDateInSaoPaulo } from "../../lib/civil-date";
import type { PluggyResource } from "./client";
import { signedCentsFrom } from "./money";

/**
 * Normalização das transações das contas de depósito (SPEC-117, RN-29). Lê só
 * `id`, `date`, `type`, `status`, `amount`, `currencyCode`,
 * `amountInAccountCurrency` e `category`; nunca `description`,
 * `descriptionRaw`, `paymentData`, `merchant`, `creditCardMetadata` nem
 * `balance` (minimização, ADR 0011). As transações vivem só na memória durante
 * a sincronização: o banco guarda apenas os totais por conta e competência.
 */

/** Categoria da Pluggy para transferência entre contas do mesmo titular. */
export const OWN_TRANSFER_CATEGORY_PREFIX = "same person transfer";

const BRL = "BRL";

/** Lê só a chave pedida, sem percorrer o objeto (nunca toca nas demais). */
function stringField(resource: PluggyResource, key: string): string | null {
  const value = resource[key];
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

/**
 * Converte uma transação da Pluggy no que a regra usa; `null` = rejeitada
 * (impede a troca dos totais). `date` é um instante UTC convertido para a data
 * civil de São Paulo; a direção vem de `type` e o valor é o módulo de `amount`
 * (ou de `amountInAccountCurrency` em moeda estrangeira).
 */
export function normalizeTransaction(
  resource: PluggyResource,
): CashFlowTransaction | null {
  if (stringField(resource, "id") === null) return null;

  const rawDate = stringField(resource, "date");
  if (rawDate === null) return null;
  const instant = new Date(rawDate);
  if (Number.isNaN(instant.getTime())) return null;
  const date = civilDateInSaoPaulo(instant);

  const type = stringField(resource, "type");
  let direction: CashFlowTransaction["direction"];
  if (type === "CREDIT") direction = "inflow";
  else if (type === "DEBIT") direction = "outflow";
  else return null;

  const status = stringField(resource, "status");
  if (status === null) return null;

  const currency = stringField(resource, "currencyCode");
  const rawAmount =
    currency !== null && currency.trim().toUpperCase() !== BRL
      ? resource.amountInAccountCurrency
      : resource.amount;
  if (typeof rawAmount !== "number" && typeof rawAmount !== "string") {
    return null;
  }
  const cents = signedCentsFrom(rawAmount);
  if (!cents.ok || cents.cents === null) return null;

  const category = stringField(resource, "category");
  const ownTransfer =
    category !== null &&
    category.trim().toLowerCase().startsWith(OWN_TRANSFER_CATEGORY_PREFIX);

  return {
    status,
    direction,
    amountCents: Math.abs(cents.cents),
    date,
    ownTransfer,
  };
}

/** Competências e janela pedida à Pluggy numa sincronização. */
export type TransactionWindow = {
  current: Competence;
  previous: Competence;
  /** Véspera do 1º dia de `previous` (um dia de folga). */
  dateFrom: string;
  /** Dia seguinte ao último dia de `current` (um dia de folga). */
  dateTo: string;
};

/**
 * Competência corrente e anterior pela data civil de `now` em São Paulo, e a
 * janela pedida à Pluggy com um dia de folga em cada ponta: a documentação não
 * diz em que fuso `dateFrom`/`dateTo` são lidos. O filtro exato é feito depois,
 * pela competência.
 */
export function transactionWindow(now: Date): TransactionWindow {
  const current = competenceFromDate(civilDateInSaoPaulo(now));
  const previous = addMonths(current, -1);
  return {
    current,
    previous,
    dateFrom: addDays(`${previous}-01`, -1),
    dateTo: addDays(lastDay(current), 1),
  };
}
