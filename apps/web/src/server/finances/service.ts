import {
  type Obligation,
  availableCash,
  classifyObligation,
  creditCardObligation,
  dueObligationsIncomplete,
  dueObligationsTotal,
  summarizeCreditCard,
} from "@ankyra/core";
import type { Database } from "../../db/client";
import { civilDateInSaoPaulo } from "../../lib/civil-date";
import type {
  CardDto,
  FinancesDto,
  ObligationsDto,
} from "../contracts/finances";
import {
  listCashAccounts,
  listCreditCards,
} from "../open-finance/accounts-repository";
import type { PluggyEnvironment } from "../open-finance/config";

/** Obrigação com o nome que a tela mostra. */
export type NamedObligation = Obligation & { name: string };

/** Uma fonte de obrigações (cartões; empréstimos na SPEC-116). */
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
    items,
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
    if (obligation) cardObligations.push({ ...obligation, name: card.name });
  }

  return {
    caixa: {
      totalCents: cash.totalCents,
      syncedAt: cash.oldestObservedAt?.toISOString() ?? null,
      stale: cash.stale,
      accounts: cash.accounts,
    },
    cartoes: { items: cardItems },
    obrigacoes: collectObligations(
      [{ known: cardsKnown, obligations: cardObligations }],
      today,
    ),
  };
}
