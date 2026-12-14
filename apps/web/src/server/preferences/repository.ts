import { eq } from "drizzle-orm";
import type { Database } from "../../db/client";
import { preferences } from "../../db/schema";
import type { PreferencesPatch, ThemeChoice } from "../contracts/preferences";
import {
  DEFAULT_CONTRIBUTION_CENTS,
  DEFAULT_PLAN_PREFERENCE_VALUES,
} from "../plan/preferences";

/** Linha de `preferences` como a tela e o plano a leem. */
export type PreferenceRow = {
  theme: ThemeChoice;
  defaultContributionCents: number;
  minOrderCents: number;
  roundLotCents: number;
  /** Reserva do aporte sugerido pelo saldo (SPEC-114); não entra nas ordens. */
  reserveCents: number;
};

/** Sem linha, o usuário vê os padrões: tema do sistema e os de RN-09. */
export const DEFAULT_PREFERENCE_ROW: Readonly<PreferenceRow> = {
  theme: "system",
  defaultContributionCents: DEFAULT_CONTRIBUTION_CENTS,
  minOrderCents: DEFAULT_PLAN_PREFERENCE_VALUES.minOrderCents,
  roundLotCents: DEFAULT_PLAN_PREFERENCE_VALUES.roundLotCents,
  reserveCents: 0,
};

export type PreferencesRepository = {
  read(userId: string): Promise<PreferenceRow>;
  /** Aplica só os campos enviados; cria a linha com os padrões se faltar. */
  update(
    userId: string,
    patch: PreferencesPatch,
    now: Date,
  ): Promise<PreferenceRow>;
};

export function createPreferencesRepository(
  db: Database,
): PreferencesRepository {
  const read = async (userId: string): Promise<PreferenceRow> => {
    const [row] = await db
      .select({
        theme: preferences.theme,
        defaultContributionCents: preferences.defaultContributionCents,
        minOrderCents: preferences.minOrderCents,
        roundLotCents: preferences.roundLotCents,
        reserveCents: preferences.reserveCents,
      })
      .from(preferences)
      .where(eq(preferences.userId, userId))
      .limit(1);
    return row === undefined
      ? { ...DEFAULT_PREFERENCE_ROW }
      : { ...row, theme: row.theme as ThemeChoice };
  };

  return {
    read,
    async update(userId, patch, now) {
      await db
        .insert(preferences)
        .values({ userId, ...patch, updatedAt: now })
        .onConflictDoUpdate({
          target: preferences.userId,
          set: { ...patch, updatedAt: now },
        });
      return read(userId);
    },
  };
}
