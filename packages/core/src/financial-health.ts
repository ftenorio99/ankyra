import { type CivilDate, type Competence, isCivilDate } from "./competence";
import { type Cents, assertCents } from "./money";
import type { ObligationSource, ObligationState } from "./obligations";

/**
 * Estado da saúde financeira e alertas (RN-30, ADR 0011). Só compara os blocos
 * já calculados pelas outras regras do épico 9 (RN-26 a RN-29): sem `Date`,
 * relógio, rede, banco nem texto de interface. Os alertas saem como códigos e
 * fatos (números, contagens, datas); a frase é montada fora do núcleo.
 */

/** Estável, Atenção e Incompleto. */
export type FinancialHealthState = "stable" | "attention" | "incomplete";

/** Alta, Média e Informativa. */
export type AlertSeverity = "high" | "medium" | "info";

/** Os alertas na ordem da tabela de RN-30. */
export const HEALTH_ALERT_ORDER = [
  "cash_below_obligations",
  "liquidity_unknown",
  "outflow_exceeds_inflow",
  "high_card_usage",
  "installments_weigh_on_inflow",
  "loan_incomplete",
  "card_bill_due",
  "month_uncategorized",
] as const;

export type HealthAlertCode = (typeof HEALTH_ALERT_ORDER)[number];

/** Gravidade de cada alerta (RN-30). */
export const HEALTH_ALERT_SEVERITY: Readonly<
  Record<HealthAlertCode, AlertSeverity>
> = {
  cash_below_obligations: "high",
  liquidity_unknown: "medium",
  outflow_exceeds_inflow: "medium",
  high_card_usage: "medium",
  installments_weigh_on_inflow: "medium",
  loan_incomplete: "medium",
  card_bill_due: "info",
  month_uncategorized: "info",
};

/** Uso do limite a partir do qual o cartão alerta: 80,00% (ADR 0011). */
export const HIGH_CARD_USAGE_BASIS_POINTS = 8000;

/** Parcelas a partir desta fração das entradas alertam: 30,00% (ADR 0011). */
export const INSTALLMENTS_INFLOW_SHARE_BASIS_POINTS = 3000;

/** Uma obrigação como o bloco `obrigacoes` a lista (sem as quitadas). */
export type HealthObligationInput = {
  source: ObligationSource;
  state: ObligationState;
  dueDate: CivilDate | null;
  /** `null` = valor não informado ou não confirmado. */
  amountCents: Cents | null;
  /** Recurso de origem antigo ou com falha (RN-28). */
  outdated: boolean;
};

export type FinancialHealthInput = {
  /** Caixa disponível (RN-26). */
  cash: { accounts: number; totalCents: Cents };
  /** Obrigações (RN-28). */
  obligations: {
    considered: boolean;
    dueTotalCents: Cents | null;
    incomplete: boolean;
    items: readonly HealthObligationInput[];
  };
  /** Cartões (RF-71): uso do limite em pontos-base, `null` = não informado. */
  cards: ReadonlyArray<{ usageBasisPoints: number | null }>;
  /** Empréstimos (RF-72). */
  loans: { incompleteCount: number; totalInstallmentCents: Cents | null };
  /** Mês corrente (RN-29); `null` sem totais na competência. */
  month: {
    competence: Competence;
    inflowCents: Cents;
    outflowCents: Cents;
    resultCents: number;
    /** A maioria das lançadas veio sem categoria (RN-29). */
    categoriesUnavailable: boolean;
  } | null;
};

export type HealthAlertFacts =
  | {
      code: "cash_below_obligations";
      cashCents: Cents;
      dueTotalCents: Cents;
      shortfallCents: Cents;
    }
  | {
      code: "liquidity_unknown";
      /** Nenhuma conta de depósito no caixa. */
      missingCash: boolean;
      /** Alguma vencida ou próxima sem valor. */
      missingObligationValue: boolean;
      /** Alguma vencida ou próxima de recurso antigo ou com falha. */
      outdatedObligations: boolean;
    }
  | {
      code: "outflow_exceeds_inflow";
      competence: Competence;
      resultCents: number;
    }
  | { code: "high_card_usage"; count: number; highestBasisPoints: number }
  | {
      code: "installments_weigh_on_inflow";
      competence: Competence;
      installmentCents: Cents;
      inflowCents: Cents;
      shareBasisPoints: number;
    }
  | { code: "loan_incomplete"; count: number }
  | { code: "card_bill_due"; count: number; earliestDueDate: CivilDate }
  | { code: "month_uncategorized"; competence: Competence };

export type HealthAlert = {
  code: HealthAlertCode;
  severity: AlertSeverity;
  facts: HealthAlertFacts;
};

export type FinancialHealth = {
  state: FinancialHealthState;
  /** Do mais grave ao informativo; empatados, na ordem de RN-30. */
  alerts: HealthAlert[];
};

const SEVERITY_RANK: Readonly<Record<AlertSeverity, number>> = {
  high: 0,
  medium: 1,
  info: 2,
};

function assertCount(value: number, field: string): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new RangeError(`contagem inválida: ${field}`);
  }
}

function assertNonNegativeCents(value: Cents, field: string): void {
  assertCents(value);
  if (value < 0) throw new RangeError(`valor negativo: ${field}`);
}

function validate(input: FinancialHealthInput): void {
  assertCount(input.cash.accounts, "cash.accounts");
  assertNonNegativeCents(input.cash.totalCents, "cash.totalCents");
  const { obligations, loans, month } = input;
  if (obligations.dueTotalCents !== null) {
    assertNonNegativeCents(obligations.dueTotalCents, "dueTotalCents");
  }
  for (const item of obligations.items) {
    if (item.dueDate !== null && !isCivilDate(item.dueDate)) {
      throw new RangeError("data inválida: dueDate");
    }
    if (item.amountCents !== null) {
      assertNonNegativeCents(item.amountCents, "amountCents");
    }
  }
  for (const card of input.cards) {
    if (card.usageBasisPoints !== null) {
      assertCount(card.usageBasisPoints, "usageBasisPoints");
    }
  }
  assertCount(loans.incompleteCount, "loans.incompleteCount");
  if (loans.totalInstallmentCents !== null) {
    assertNonNegativeCents(
      loans.totalInstallmentCents,
      "totalInstallmentCents",
    );
  }
  if (month !== null) {
    assertNonNegativeCents(month.inflowCents, "inflowCents");
    assertNonNegativeCents(month.outflowCents, "outflowCents");
    assertCents(month.resultCents);
  }
}

function isDue(state: ObligationState): boolean {
  return state === "overdue" || state === "upcoming";
}

function collectAlerts(input: FinancialHealthInput): HealthAlertFacts[] {
  const { cash, obligations, cards, loans, month } = input;
  const facts: HealthAlertFacts[] = [];

  // Caixa não cobre: o total conhecido é um piso do real, então vale também
  // com obrigações incompletas.
  if (
    cash.accounts > 0 &&
    obligations.dueTotalCents !== null &&
    cash.totalCents < obligations.dueTotalCents
  ) {
    facts.push({
      code: "cash_below_obligations",
      cashCents: cash.totalCents,
      dueTotalCents: obligations.dueTotalCents,
      shortfallCents: obligations.dueTotalCents - cash.totalCents,
    });
  }

  if (cash.accounts === 0 || obligations.incomplete) {
    const due = obligations.items.filter((item) => isDue(item.state));
    facts.push({
      code: "liquidity_unknown",
      missingCash: cash.accounts === 0,
      missingObligationValue:
        obligations.incomplete && due.some((item) => item.amountCents === null),
      outdatedObligations:
        obligations.incomplete && due.some((item) => item.outdated),
    });
  }

  if (month !== null && month.resultCents < 0) {
    facts.push({
      code: "outflow_exceeds_inflow",
      competence: month.competence,
      resultCents: month.resultCents,
    });
  }

  const high = cards
    .map((card) => card.usageBasisPoints)
    .filter(
      (usage): usage is number =>
        usage !== null && usage >= HIGH_CARD_USAGE_BASIS_POINTS,
    );
  if (high.length > 0) {
    facts.push({
      code: "high_card_usage",
      count: high.length,
      highestBasisPoints: Math.max(...high),
    });
  }

  const installments = loans.totalInstallmentCents;
  if (
    installments !== null &&
    installments > 0 &&
    month !== null &&
    month.inflowCents > 0
  ) {
    // BigInt: o produto passa de Number.MAX_SAFE_INTEGER com valores grandes.
    const share = (BigInt(installments) * 10_000n) / BigInt(month.inflowCents);
    if (
      BigInt(installments) * 10_000n >=
      BigInt(month.inflowCents) * BigInt(INSTALLMENTS_INFLOW_SHARE_BASIS_POINTS)
    ) {
      facts.push({
        code: "installments_weigh_on_inflow",
        competence: month.competence,
        installmentCents: installments,
        inflowCents: month.inflowCents,
        shareBasisPoints: Number(share),
      });
    }
  }

  if (loans.incompleteCount > 0) {
    facts.push({ code: "loan_incomplete", count: loans.incompleteCount });
  }

  const bills = obligations.items.filter(
    (item) => item.source === "credit_card" && item.state === "upcoming",
  );
  if (bills.length > 0) {
    const dates = bills
      .map((item) => item.dueDate)
      .filter((date): date is CivilDate => date !== null)
      .sort();
    const earliest = dates[0];
    if (earliest !== undefined) {
      facts.push({
        code: "card_bill_due",
        count: bills.length,
        earliestDueDate: earliest,
      });
    }
  }

  if (month !== null && month.categoriesUnavailable) {
    facts.push({ code: "month_uncategorized", competence: month.competence });
  }

  return facts;
}

/** RN-30: estado da saúde financeira e alertas, do mais grave ao informativo. */
export function financialHealth(input: FinancialHealthInput): FinancialHealth {
  validate(input);
  const alerts: HealthAlert[] = collectAlerts(input)
    .map((facts) => ({
      code: facts.code,
      severity: HEALTH_ALERT_SEVERITY[facts.code],
      facts,
    }))
    .sort(
      (a, b) =>
        SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] ||
        HEALTH_ALERT_ORDER.indexOf(a.code) - HEALTH_ALERT_ORDER.indexOf(b.code),
    );
  // Incompleto antes de Atenção: sem conta de depósito, "Liquidez não
  // calculada" (média) sempre aparece.
  let state: FinancialHealthState = "stable";
  if (input.cash.accounts === 0) state = "incomplete";
  else if (alerts.some((alert) => alert.severity !== "info")) {
    state = "attention";
  }
  return { state, alerts };
}
