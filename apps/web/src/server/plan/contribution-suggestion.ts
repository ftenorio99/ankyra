import { suggestedContribution } from "@ankyra/core";
import type { Database } from "../../db/client";
import type { FinancesDto } from "../contracts/finances";
import type { ContributionSuggestionDto } from "../contracts/plan";
import { loadFinances } from "../finances/service";
import type { PluggyEnvironment } from "../open-finance/config";
import { listConnections } from "../open-finance/repository";
import { createPreferencesRepository } from "../preferences/repository";

/**
 * Obrigações próximas (RN-28) que saem do aporte sugerido. É o único ponto que
 * lê obrigações para a sugestão: o total do bloco `obrigacoes` (SPEC-115), que
 * é `null` sem nenhuma fonte conhecida ("obrigações não consideradas"). Quando
 * falta o valor de alguma obrigação vencida ou próxima (ex.: parcela sem valor,
 * SPEC-116), o total conhecido continua descontado e `incomplete` fica
 * verdadeiro: a tela avisa que o desconto pode ser maior (RN-30).
 */
export function dueObligationsFrom(finances: FinancesDto): {
  cents: number | null;
  incomplete: boolean;
} {
  const cents = finances.obrigacoes.dueTotalCents;
  return {
    cents,
    incomplete: cents !== null && finances.obrigacoes.incomplete,
  };
}

/**
 * Aporte sugerido pelo saldo (SPEC-114). Só lê o banco: não grava nada nem
 * chama a Pluggy. Sem conexão no ambiente configurado devolve `null`, e a tela
 * Plano fica como antes. Caixa antigo (RN-26) nunca vira número.
 */
export async function loadContributionSuggestion(
  db: Database,
  userId: string,
  options: { environment: PluggyEnvironment; now: Date },
): Promise<ContributionSuggestionDto | null> {
  const connections = await listConnections(db, userId);
  if (!connections.some((row) => row.environment === options.environment)) {
    return null;
  }

  const finances = await loadFinances(db, userId, options);
  const { reserveCents } = await createPreferencesRepository(db).read(userId);
  const dueObligations = dueObligationsFrom(finances);
  const dueObligationsCents = dueObligations.cents;
  const cash = finances.caixa;

  if (cash.accounts === 0 || cash.syncedAt === null) {
    return { status: "no_accounts" };
  }
  if (cash.stale) return { status: "stale", syncedAt: cash.syncedAt };

  const suggestion = suggestedContribution({
    availableCashCents: cash.totalCents,
    reserveCents,
    dueObligationsCents,
  });
  return {
    status: "available",
    suggestedCents: suggestion.cents,
    availableCashCents: cash.totalCents,
    reserveCents,
    dueObligationsCents,
    obligationsConsidered: suggestion.obligationsConsidered,
    obligationsIncomplete: dueObligations.incomplete,
    syncedAt: cash.syncedAt,
  };
}
