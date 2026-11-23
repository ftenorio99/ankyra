import type { AssetClass, PlanKind, Position, SignalState } from "@ankyra/core";
import { z } from "zod";
import { MAX_CONTRIBUTION_CENTS, PLAN_MODES } from "./plan";

/**
 * Contratos do fechamento do mês (`/api/plano/concluir`, `/api/plano/fechamentos`).
 * O mesmo tipo `MonthClose` serve à rota, ao histórico e à tela.
 */

/** Competência `AAAA-MM`, com mês de 01 a 12. */
export const competenceSchema = z.string().regex(/^[0-9]{4}-(0[1-9]|1[0-2])$/);

/** Corpo de `POST /api/plano/concluir`: todos os campos são obrigatórios. */
export const completeMonthSchema = z.object({
  competence: competenceSchema,
  contributionCents: z.number().int().min(0).max(MAX_CONTRIBUTION_CENTS),
  mode: z.enum(PLAN_MODES),
});

export type CompleteMonthInput = z.infer<typeof completeMonthSchema>;

/** Posição lida no fechamento: o que entrou no cálculo e o que ficou de fora. */
export type MonthClosePosition = {
  code: string;
  assetClass: AssetClass | null;
  mapping: Position["mapping"];
  valueCents: number;
};

/** Ordens por classe, com as seis classes (zeros inclusive). */
export type MonthCloseOrders = Record<AssetClass, number>;

/** Fechamento como a API e a tela o recebem (RN-24). */
export type MonthClose = {
  id: string;
  /** Mês fechado, `AAAA-MM`. */
  competence: string;
  methodologyVersion: string;
  signal: {
    state: SignalState;
    /** Data civil `AAAA-MM-DD` da última mudança da Selic, ou `null`. */
    lastChange: string | null;
    changePp: number | null;
  };
  planType: PlanKind;
  outsideCalendar: boolean;
  contributionCents: number;
  valueBeforeCents: number;
  positions: {
    items: MonthClosePosition[];
    byClass: Record<AssetClass, number>;
  };
  computedOrders: MonthCloseOrders;
  executableOrders: MonthCloseOrders;
  preferences: { minOrderCents: number; roundLotCents: number };
  concludedAt: string;
  reopenedAt: string | null;
};

/** Valores que o servidor grava ao concluir, sem `id` nem reabertura. */
export type MonthCloseValues = Omit<
  MonthClose,
  "id" | "concludedAt" | "reopenedAt"
> & {
  concludedAt: Date;
};

/** Corpo de `GET /api/plano/fechamentos`: ativos e reabertos, do mais novo. */
export type MonthCloseList = { closes: MonthClose[] };
