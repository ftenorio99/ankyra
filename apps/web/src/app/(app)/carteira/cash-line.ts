import { formatBRL, formatDayMonth } from "../../../lib/format";
import type { CashDto } from "../../../server/contracts/finances";

/** Linha do caixa disponível (RN-26) na seção Posições da Carteira. */
export function cashLineText(cash: CashDto, now: Date): string {
  if (cash.accounts === 0 || cash.syncedAt === null) {
    return "Caixa disponível: nenhuma conta de depósito sincronizada.";
  }
  const line = `Caixa disponível: ${formatBRL(cash.totalCents)} · sincronizado em ${formatDayMonth(cash.syncedAt, now)}.`;
  return cash.stale ? `${line} Saldo antigo (há mais de 7 dias).` : line;
}
