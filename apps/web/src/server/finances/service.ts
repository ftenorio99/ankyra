import { availableCash } from "@ankyra/core";
import type { Database } from "../../db/client";
import type { FinancesDto } from "../contracts/finances";
import { listCashAccounts } from "../open-finance/accounts-repository";
import type { PluggyEnvironment } from "../open-finance/config";

/**
 * Serviço único das finanças do usuário (épico 9): alimenta `GET /api/financas`
 * e as telas no servidor. Só lê o banco, nunca a Pluggy. As contas lidas são só
 * as de conexões do ambiente pedido: sandbox e produção não se misturam.
 */
export async function loadFinances(
  db: Database,
  userId: string,
  options: { environment: PluggyEnvironment; now: Date },
): Promise<FinancesDto> {
  const cashAccounts = await listCashAccounts(db, userId, options.environment);
  const cash = availableCash(cashAccounts, options.now);
  return {
    caixa: {
      totalCents: cash.totalCents,
      syncedAt: cash.oldestObservedAt?.toISOString() ?? null,
      stale: cash.stale,
      accounts: cash.accounts,
    },
  };
}
