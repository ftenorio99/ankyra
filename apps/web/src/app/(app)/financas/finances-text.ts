import type { ObligationState } from "@ankyra/core";
import {
  formatBRL,
  formatCivilDayMonth,
  formatCompetence,
  formatDayMonth,
} from "../../../lib/format";
import type {
  CardDto,
  FinancesDto,
  HealthDto,
  LoanItemDto,
  LoanMissingFieldDto,
  ObligationItemDto,
  ResourceState,
} from "../../../server/contracts/finances";

/**
 * Textos da tela Finanças (SPEC-118): estado, vazios, linha do recurso e
 * rótulos. Fatos, sem imperativo nem recomendação (`linguagem-e-avisos.md`).
 */

/** Âncora da conexão na Carteira, onde estão conectar e reautorizar. */
export const OPEN_FINANCE_HREF = "/carteira#open-finance";

export type TextLink = { label: string; href: string };

export const HEALTH_STATE_TEXT: Record<HealthDto["state"], string> = {
  stable: "Estável.",
  attention: "Atenção.",
  incomplete: "Incompleto.",
};

export const NO_ALERT_TEXT = "Nenhum alerta nas regras de saúde financeira.";

/** Frase e link da abertura no estado Incompleto, pelo estado das contas. */
export function incompleteOpening(accounts: ResourceState): {
  text: string;
  link: TextLink;
} {
  if (accounts === "no_connection") {
    return {
      text: "Nenhuma conexão de Open Finance.",
      link: { label: "Conectar uma instituição", href: OPEN_FINANCE_HREF },
    };
  }
  if (accounts === "not_authorized") {
    return {
      text: "A conexão não autorizou a leitura das contas de depósito.",
      link: { label: "Reautorizar na Carteira", href: OPEN_FINANCE_HREF },
    };
  }
  return {
    text: "Nenhuma conta de depósito sincronizada.",
    link: { label: "Ver as conexões na Carteira", href: OPEN_FINANCE_HREF },
  };
}

export type ResourceKey = keyof HealthDto["resources"];

/** Nome do recurso e a terminação do particípio (contas e transações são femininas). */
const RESOURCE_NAME: Record<
  ResourceKey,
  { lower: string; title: string; ending: "os" | "as" }
> = {
  accounts: { lower: "contas", title: "Contas", ending: "as" },
  creditCards: { lower: "cartões", title: "Cartões", ending: "os" },
  loans: { lower: "empréstimos", title: "Empréstimos", ending: "os" },
  transactions: { lower: "transações", title: "Transações", ending: "as" },
};

/**
 * Linha do recurso abaixo de uma seção, quando ele não está `ok`. Sem conexão
 * não há linha: a abertura já leva à conexão.
 */
export function resourceLine(
  resource: ResourceKey,
  state: ResourceState,
): { text: string; link: TextLink | null } | null {
  const name = RESOURCE_NAME[resource];
  switch (state) {
    case "not_authorized":
      return {
        text: `A conexão não autorizou a leitura de ${name.lower}.`,
        link: { label: "Reautorizar na Carteira", href: OPEN_FINANCE_HREF },
      };
    case "failed":
      return {
        text: `${name.title} não atualizad${name.ending} na última tentativa. Os valores são os da última sincronização válida.`,
        link: null,
      };
    case "pending":
      return {
        text: `${name.title} ainda não sincronizad${name.ending}.`,
        link: null,
      };
    default:
      return null;
  }
}

export const OBLIGATION_STATE_TEXT: Record<ObligationState, string> = {
  overdue: "vencida",
  upcoming: "próxima",
  future: "futura",
  no_date: "sem data",
  settled: "quitada",
};

export const STALE_TEXT = "Dados antigos (há mais de 7 dias).";
export const STALE_CASH_TEXT = "Saldo antigo (há mais de 7 dias).";
export const NO_DEPOSIT_TEXT = "Nenhuma conta de depósito sincronizada.";

/** "sincronizado em DD/MM". */
export function syncedText(iso: string, now: Date): string {
  return `sincronizado em ${formatDayMonth(iso, now)}`;
}

/** Valor de uma obrigação, ou por que ele falta. */
export function obligationValue(item: ObligationItemDto): string {
  if (item.amountCents !== null) return formatBRL(item.amountCents);
  // Fatura vencida sem pagamento registrado (RN-28): valor desconhecido.
  if (item.source === "credit_card" && item.state === "overdue") {
    return "valor não confirmado";
  }
  return "valor não informado";
}

/** "{nome} · vencida em DD/MM" ou "{nome} · vence em DD/MM". */
export function obligationLabel(
  item: ObligationItemDto,
  today: string,
): string {
  if (item.dueDate === null) return `${item.name} · sem data`;
  const date = formatCivilDayMonth(item.dueDate, today);
  return item.state === "overdue"
    ? `${item.name} · vencida em ${date}`
    : `${item.name} · vence em ${date}`;
}

/** Nota de uma obrigação de recurso desatualizado, com a data da origem. */
export function obligationFootnote(
  item: ObligationItemDto,
  now: Date,
): string | null {
  if (!item.outdated) return null;
  return `Dados de ${formatDayMonth(item.observedAt, now)}, não atualizados; fora do total.`;
}

/** Avisos abaixo do total das obrigações (RN-28). */
export function obligationNotes(
  obligations: FinancesDto["obrigacoes"],
): string[] {
  const notes: string[] = [];
  const due = obligations.items.filter(
    (item) => item.state === "overdue" || item.state === "upcoming",
  );
  if (due.some((item) => item.amountCents === null)) {
    notes.push("Falta o valor de alguma obrigação; o total não a inclui.");
  }
  if (obligations.outdated) {
    notes.push(
      "Obrigação de dados antigos ou não atualizados fica fora do total.",
    );
  }
  const undated = obligations.items.filter(
    (item) => item.state === "no_date" && item.amountCents !== null,
  ).length;
  if (undated === 1) notes.push("1 obrigação sem data não entra no total.");
  if (undated > 1) {
    notes.push(`${undated} obrigações sem data não entram no total.`);
  }
  return notes;
}

/** Vazio da seção A vencer, ou `null` quando há o que listar. */
export function obligationsEmptyText(
  obligations: FinancesDto["obrigacoes"],
): string | null {
  if (!obligations.considered) {
    return "Cartões e empréstimos ainda não sincronizados nas conexões.";
  }
  const due = obligations.items.some(
    (item) => item.state === "overdue" || item.state === "upcoming",
  );
  return due ? null : "Nenhuma obrigação vencida ou nos próximos 30 dias.";
}

/** Uso em % inteiro, arredondado para baixo (79,99% → "79%"). */
function usagePercent(basisPoints: number): string {
  return `${Math.floor(basisPoints / 100)}%`;
}

/** Valor da linha do cartão: a fatura a vencer, ou por que ela falta. */
export function cardValue(card: CardDto): string {
  if (card.dueDate === null) return "sem fatura fechada";
  if (card.billCents !== null) return formatBRL(card.billCents);
  if (card.state === "overdue") return "valor não confirmado";
  return "fatura não informada";
}

/**
 * Nota do cartão: a fatura a vencer (vencimento e estado) e, separado, o limite
 * usado, o limite e o uso (limite usado ÷ limite, que inclui parcelas futuras).
 */
export function cardFootnote(card: CardDto, today: string): string {
  const bill =
    card.dueDate === null
      ? "Sem fatura fechada"
      : `Fatura com vencimento em ${formatCivilDayMonth(card.dueDate, today)} · ${OBLIGATION_STATE_TEXT[card.state]}`;
  const parts = [bill];
  if (card.state === "overdue" && card.billCents === null) {
    parts.push("pagamento não registrado pela instituição");
  }
  const { usedLimitCents, creditLimitCents } = card;
  if (usedLimitCents !== null && creditLimitCents !== null) {
    parts.push(
      `limite usado ${formatBRL(usedLimitCents)} de ${formatBRL(creditLimitCents)}`,
    );
  } else {
    parts.push(
      usedLimitCents === null
        ? "limite usado não informado"
        : `limite usado ${formatBRL(usedLimitCents)}`,
      creditLimitCents === null
        ? "limite não informado"
        : `limite ${formatBRL(creditLimitCents)}`,
    );
  }
  parts.push(
    card.usageBasisPoints === null
      ? "uso não informado"
      : `uso ${usagePercent(card.usageBasisPoints)}`,
  );
  return parts.join(" · ");
}

/** Vazio da seção Cartões. */
export function cardsEmptyText(creditCards: ResourceState): string {
  return creditCards === "ok"
    ? "Nenhum cartão nas conexões."
    : "Cartões ainda não sincronizados nas conexões.";
}

/** Menor data da origem entre os cartões (ISO), ou `null` sem cartão. */
export function oldestObservedAt(cards: readonly CardDto[]): string | null {
  let oldest: string | null = null;
  for (const card of cards) {
    if (oldest === null || card.observedAt < oldest) oldest = card.observedAt;
  }
  return oldest;
}

const MISSING_TEXT: Record<LoanMissingFieldDto, string> = {
  outstanding_balance: "saldo devedor",
  installment: "parcela",
  next_due_date: "vencimento",
};

/** Valor da linha do empréstimo: o saldo devedor. */
export function loanValue(loan: LoanItemDto): string {
  if (loan.settled) return "quitado";
  return loan.outstandingBalanceCents === null
    ? "saldo não informado"
    : formatBRL(loan.outstandingBalanceCents);
}

/** Nota do empréstimo: parcela, próximo vencimento e campos ausentes. */
export function loanFootnote(loan: LoanItemDto, today: string): string {
  const installment =
    loan.installmentCents === null
      ? "Parcela não informada"
      : `Parcela ${formatBRL(loan.installmentCents)}`;
  const due =
    loan.nextDueDate === null
      ? "próximo vencimento não informado"
      : `próximo vencimento ${formatCivilDayMonth(loan.nextDueDate, today)}`;
  const line = `${installment} · ${due}`;
  if (loan.missing.length === 0) return line;
  const fields = loan.missing.map((field) => MISSING_TEXT[field]);
  const list =
    fields.length === 1
      ? fields[0]
      : `${fields.slice(0, -1).join(", ")} e ${fields[fields.length - 1]}`;
  const verb = fields.length === 1 ? "não informado" : "não informados";
  const missing = `Dados incompletos: ${list} ${verb} pela instituição.`;
  return `${line}. ${missing}`;
}

/** Resultado com sinal tipográfico: "+R$ 500,00" ou "−R$ 1.000,00". */
export function signedBRL(cents: number): string {
  if (cents > 0) return `+${formatBRL(cents)}`;
  return formatBRL(cents);
}

/** Vazio do mês corrente. */
export function monthEmptyText(competence: string): string {
  return `Entradas e saídas de ${formatCompetence(competence)} ainda não sincronizadas.`;
}

/** Aviso do mês sem categorias (RN-29). */
export const UNCATEGORIZED_MONTH_TEXT =
  "A maioria das transações do mês veio sem categoria: transferências entre contas próprias podem estar somadas nas entradas e saídas.";
