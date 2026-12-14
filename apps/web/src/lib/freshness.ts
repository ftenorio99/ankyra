const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * RN-14/RN-26: dado sincronizado é antigo quando passa de 7 dias (exatamente 7
 * dias ainda vale). Sem data ou data inválida não é antigo.
 */
export function isSyncStale(
  lastSyncedAt: string | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!lastSyncedAt) return false;
  const syncedMs = new Date(lastSyncedAt).getTime();
  if (Number.isNaN(syncedMs)) return false;
  return now.getTime() - syncedMs > SEVEN_DAYS_MS;
}
