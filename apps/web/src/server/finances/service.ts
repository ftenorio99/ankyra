import {
  type Obligation,
  addMonths,
  availableCash,
  classifyObligation,
  creditCardObligation,
  dueObligationsIncomplete,
  dueObligationsTotal,
  financialHealth,
  isStaleObservation,
  loanMissingFields,
  loanObligation,
  monthCashFlow,
  monthCategoryCoverage,
  competenceFromDate,
  summarizeCreditCard,
  summarizeLoans,
} from "@ankyra/core";
import type { Database } from "../../db/client";
import { civilDateInSaoPaulo } from "../../lib/civil-date";
import type {
  CardDto,
  FinancesDto,
  HealthDto,
  LoanItemDto,
  LoansDto,
  MonthBlockDto,
  MonthCashFlowDto,
  ObligationsDto,
} from "../contracts/finances";
import {
  listCashAccounts,
  listCreditCards,
} from "../open-finance/accounts-repository";
import {
  type MonthTotalRow,
  listMonthTotals,
} from "../open-finance/cash-flow-repository";
import type { PluggyEnvironment } from "../open-finance/config";
import {
  type LoanConnectionState,
  type LoanRow,
  listLoansForUser,
} from "../open-finance/loans-repository";
import { alertMessage } from "./health-text";
import {
  aggregateResourceStates,
  listResourceStatuses,
} from "./resource-states";

/** Obrigação com o nome e a data da origem que a tela mostra. */
export type NamedObligation = Obligation & { name: string; observedAt: Date };

/**
 * Frescor de uma obrigação (SPEC-118, RN-28): o recurso de origem está
 * desatualizado quando a última coleta da conexão não foi autorizada, ou
 * quando a data da origem passou de 7 dias (o limite de RN-26). Uma coleta
 * com falha não basta: os dados anteriores continuam valendo até completarem
 * 7 dias, porque o job diário e o webhook tentam de novo (decisão do dono).
 */
export function isOutdatedResource(
  resourceStatus: string | null,
  observedAt: Date,
  now: Date,
): boolean {
  return (
    resourceStatus === "not_authorized" || isStaleObservation(observedAt, now)
  );
}

/** Uma fonte de obrigações (cartões ou empréstimos). */
export type ObligationSourceInput = {
  /** A fonte já teve um conjunto válido, mesmo vazio. */
  known: boolean;
  obligations: NamedObligation[];
};

/**
 * Reúne as obrigações de todas as fontes (RN-28): `considered` é o "ou" de
 * `known`; o total e a marca de incompleto vêm do núcleo; os itens saem sem as
 * quitadas, por vencimento crescente (sem data no fim) e depois por nome.
 */
export function collectObligations(
  sources: readonly ObligationSourceInput[],
  today: string,
): ObligationsDto {
  const considered = sources.some((source) => source.known);
  const all = sources.flatMap((source) => source.obligations);
  const items = all
    .map((obligation) => ({
      source: obligation.source,
      name: obligation.name,
      amountCents: obligation.amountCents,
      dueDate: obligation.dueDate,
      state: classifyObligation(obligation, today),
      observedAt: obligation.observedAt.toISOString(),
      outdated: obligation.outdated === true,
    }))
    .filter((item) => item.state !== "settled")
    .sort((a, b) => {
      if (a.dueDate !== b.dueDate) {
        if (a.dueDate === null) return 1;
        if (b.dueDate === null) return -1;
        return a.dueDate < b.dueDate ? -1 : 1;
      }
      return a.name.localeCompare(b.name, "pt-BR");
    });
  return {
    considered,
    dueTotalCents: considered ? dueObligationsTotal(all, today) : null,
    incomplete: dueObligationsIncomplete(all, today),
    outdated: items.some(
      (item) =>
        item.outdated &&
        (item.state === "overdue" || item.state === "upcoming"),
    ),
    items,
  };
}

/** Textos fixos do bloco `emprestimos` (SPEC-116). */
export const LOANS_NOTICE = {
  unavailable: "Empréstimos ainda não sincronizados nas conexões.",
  none: "Nenhum empréstimo nas conexões",
  incomplete:
    "Há empréstimo com dados incompletos: saldo devedor, parcela ou vencimento não informados pela instituição.",
} as const;

/**
 * Bloco `emprestimos` (RF-72, RN-30): itens com os campos ausentes, totais só
 * quando todos têm o campo e o estado com o texto fixo. `none` só quando alguma
 * conexão coletou os empréstimos com sucesso; sem isso, `unavailable`.
 */
export function buildLoans(
  rows: readonly LoanRow[],
  connections: readonly LoanConnectionState[],
): LoansDto {
  const summary = summarizeLoans(rows);
  const items: LoanItemDto[] = rows
    .map((row) => ({
      id: row.id,
      productName: row.productName,
      outstandingBalanceCents: row.outstandingBalanceCents,
      installmentCents: row.installmentCents,
      nextDueDate: row.nextDueDate,
      maturityDate: row.maturityDate,
      interestRate: row.interestRate,
      settled: row.outstandingBalanceCents === 0,
      missing: loanMissingFields(row),
    }))
    .sort((a, b) => {
      if (a.nextDueDate !== b.nextDueDate) {
        if (a.nextDueDate === null) return 1;
        if (b.nextDueDate === null) return -1;
        return a.nextDueDate < b.nextDueDate ? -1 : 1;
      }
      return a.productName.localeCompare(b.productName, "pt-BR");
    });
  let state: LoansDto["state"];
  if (rows.length > 0) {
    state = summary.incompleteCount > 0 ? "incomplete" : "complete";
  } else {
    state = connections.some((c) => c.loansStatus === "ok")
      ? "none"
      : "unavailable";
  }
  const oldest = rows.reduce<Date | null>(
    (min, row) => (min === null || row.observedAt < min ? row.observedAt : min),
    null,
  );
  return {
    state,
    notice: state === "complete" ? null : LOANS_NOTICE[state],
    authorizationNeeded: connections.some(
      (c) => c.loansStatus === "not_authorized",
    ),
    syncedAt: oldest?.toISOString() ?? null,
    totalOutstandingCents: summary.totalOutstandingCents,
    totalInstallmentCents: summary.totalInstallmentCents,
    incompleteCount: summary.incompleteCount,
    items,
  };
}

/**
 * Fluxo de caixa de uma competência (RN-29): soma os totais das contas pelo
 * núcleo, com a cobertura de categoria (lançadas sem `categoryId`); sem
 * nenhuma linha, `null` (nunca zeros inventados).
 */
export function buildMonthCashFlow(
  rows: readonly MonthTotalRow[],
  competence: string,
): MonthCashFlowDto | null {
  const ofMonth = rows.filter((row) => row.competence === competence);
  if (ofMonth.length === 0) return null;
  const totals = monthCashFlow(ofMonth);
  const coverage = monthCategoryCoverage(ofMonth);
  const oldest = ofMonth.reduce<Date | null>(
    (min, row) => (min === null || row.observedAt < min ? row.observedAt : min),
    null,
  );
  return {
    competence,
    inflowCents: totals.inflowCents,
    outflowCents: totals.outflowCents,
    resultCents: totals.resultCents,
    accounts: ofMonth.length,
    syncedAt: oldest?.toISOString() ?? null,
    postedCount: coverage.postedCount,
    uncategorizedCount: coverage.uncategorizedCount,
    categoriesUnavailable: coverage.categoriesUnavailable,
  };
}

/**
 * Serviço único das finanças do usuário (épico 9): alimenta `GET /api/financas`
 * e as telas no servidor. Só lê o banco, nunca a Pluggy. As contas lidas são só
 * as de conexões do ambiente pedido: sandbox e produção não se misturam. A data
 * civil de hoje é a de São Paulo (`now` por parâmetro).
 */
export async function loadFinances(
  db: Database,
  userId: string,
  options: { environment: PluggyEnvironment; now: Date },
): Promise<FinancesDto> {
  const today = civilDateInSaoPaulo(options.now);
  const cashAccounts = await listCashAccounts(db, userId, options.environment);
  const cash = availableCash(cashAccounts, options.now);
  const { cards, cardsKnown } = await listCreditCards(
    db,
    userId,
    options.environment,
  );

  const loanData = await listLoansForUser(db, userId, options.environment);

  // Competências pela data civil de hoje em São Paulo, não pela data gravada.
  const current = competenceFromDate(today);
  const previous = addMonths(current, -1);
  const monthRows = await listMonthTotals(db, userId, options.environment, [
    previous,
    current,
  ]);
  const month: MonthBlockDto = {
    current: buildMonthCashFlow(monthRows, current),
    previous: buildMonthCashFlow(monthRows, previous),
  };
  const loanObligations: NamedObligation[] = [];
  for (const row of loanData.loans) {
    const obligation = loanObligation(row);
    if (obligation) {
      loanObligations.push({
        ...obligation,
        name: row.productName,
        observedAt: row.observedAt,
        outdated: isOutdatedResource(
          row.resourceStatus,
          row.observedAt,
          options.now,
        ),
      });
    }
  }

  const cardItems: CardDto[] = [];
  const cardObligations: NamedObligation[] = [];
  for (const card of cards) {
    const summary = summarizeCreditCard(card, today);
    cardItems.push({
      id: card.id,
      name: card.name,
      usedLimitCents: summary.usedLimitCents,
      creditLimitCents: summary.creditLimitCents,
      usageBasisPoints: summary.usageBasisPoints,
      billCents: summary.billCents,
      billTotalCents: summary.billTotalCents,
      dueDate: summary.dueDate,
      closingDate: summary.closingDate,
      state: summary.state,
      observedAt: card.observedAt.toISOString(),
    });
    const obligation = creditCardObligation(card, today);
    if (obligation) {
      cardObligations.push({
        ...obligation,
        name: card.name,
        observedAt: card.observedAt,
        outdated: isOutdatedResource(
          card.resourceStatus,
          card.observedAt,
          options.now,
        ),
      });
    }
  }

  const caixa = {
    totalCents: cash.totalCents,
    syncedAt: cash.oldestObservedAt?.toISOString() ?? null,
    stale: cash.stale,
    accounts: cash.accounts,
  };
  const emprestimos = buildLoans(loanData.loans, loanData.connections);
  const obrigacoes = collectObligations(
    [
      { known: cardsKnown, obligations: cardObligations },
      {
        // Os empréstimos são uma fonte conhecida quando alguma conexão do
        // ambiente já teve um conjunto válido, mesmo vazio.
        known: loanData.connections.some((c) => c.loansSyncedAt !== null),
        obligations: loanObligations,
      },
    ],
    today,
  );
  const statuses = await listResourceStatuses(db, userId, options.environment);
  const estado = buildHealth(
    {
      caixa,
      cartoes: { items: cardItems },
      emprestimos,
      mes: month,
      obrigacoes,
    },
    aggregateResourceStates(statuses),
  );

  return {
    caixa,
    cartoes: { items: cardItems },
    emprestimos,
    mes: month,
    obrigacoes,
    estado,
  };
}

/**
 * Bloco `estado` (RN-30, SPEC-118): o núcleo compara os outros blocos e a
 * frase de cada alerta sai de `health-text.ts`.
 */
export function buildHealth(
  finances: Omit<FinancesDto, "estado">,
  resources: HealthDto["resources"],
): HealthDto {
  const current = finances.mes.current;
  const health = financialHealth({
    cash: {
      accounts: finances.caixa.accounts,
      totalCents: finances.caixa.totalCents,
    },
    obligations: finances.obrigacoes,
    cards: finances.cartoes.items,
    loans: finances.emprestimos,
    month:
      current === null
        ? null
        : {
            competence: current.competence,
            inflowCents: current.inflowCents,
            outflowCents: current.outflowCents,
            resultCents: current.resultCents,
            categoriesUnavailable: current.categoriesUnavailable,
          },
  });
  return {
    state: health.state,
    alerts: health.alerts.map((alert) => ({
      code: alert.code,
      severity: alert.severity,
      message: alertMessage(alert),
    })),
    resources,
  };
}
