import { DEFAULT_PLAN_PREFERENCES } from "@ankyra/core";
import { eq } from "drizzle-orm";
import type { Database } from "../../db/client";
import { preferences } from "../../db/schema";

/** Preferências do plano em centavos (RF-26), com os padrões já aplicados. */
export type PlanPreferenceValues = {
  defaultContributionCents: number;
  minOrderCents: number;
  roundLotCents: number;
};

/** Aporte padrão sem linha em `preferences`: o padrão da coluna. */
export const DEFAULT_CONTRIBUTION_CENTS = 500_000;

export const DEFAULT_PLAN_PREFERENCE_VALUES: Readonly<PlanPreferenceValues> = {
  defaultContributionCents: DEFAULT_CONTRIBUTION_CENTS,
  minOrderCents: DEFAULT_PLAN_PREFERENCES.minimumOrder,
  roundLotCents: DEFAULT_PLAN_PREFERENCES.roundLot,
};

/** Lê as preferências do usuário; sem linha, devolve os padrões. Só leitura. */
export async function readPlanPreferences(
  db: Database,
  userId: string,
): Promise<PlanPreferenceValues> {
  const [row] = await db
    .select({
      defaultContributionCents: preferences.defaultContributionCents,
      minOrderCents: preferences.minOrderCents,
      roundLotCents: preferences.roundLotCents,
    })
    .from(preferences)
    .where(eq(preferences.userId, userId))
    .limit(1);
  return row ?? { ...DEFAULT_PLAN_PREFERENCE_VALUES };
}
