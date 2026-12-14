import type {
  AssetClass,
  BlockId,
  PlanBlocker,
  PlanKind,
  PlanReason,
  PlanWarning,
  SaleTaxEstimate,
  SignalState,
} from "@ankyra/core";
import { z } from "zod";

/**
 * Contratos da simulação do plano (`POST /api/plano/simular`). O mesmo tipo
 * da resposta serve à rota, à página e ao simulador do cliente.
 */

/** Maior aporte aceito: R$ 999.999.999.999,99 (ADR 0007). */
export const MAX_CONTRIBUTION_CENTS = 99_999_999_999_999;

export const PLAN_MODES = ["contribution", "rebalance"] as const;

/** Corpo da simulação; `mode` ausente vale o tipo indicado pela regra. */
export const simulatePlanSchema = z.object({
  contributionCents: z.number().int().min(0).max(MAX_CONTRIBUTION_CENTS),
  mode: z.enum(PLAN_MODES).optional(),
});

export type SimulatePlanInput = z.infer<typeof simulatePlanSchema>;

/** Estimativa de imposto de uma venda (RN-15), já serializável. */
export type OrderTaxDto = SaleTaxEstimate;

/** Ordem de uma classe: o valor calculado (RN-07, RN-08) e o executável (RN-09). */
export type PlanOrderDto = {
  assetClass: AssetClass;
  block: BlockId;
  computedCents: number;
  executableCents: number;
  /** Só nas vendas (`executableCents < 0`); `null` nas demais. */
  tax: OrderTaxDto | null;
};

export type PlanSimulation = {
  /** Mês do plano (`alvo`), `AAAA-MM`. */
  competence: string;
  /** Modo usado no cálculo. */
  planType: PlanKind;
  /** Modo indicado pela regra (RN-06). */
  ruleIndicatedType: PlanKind;
  ruleReasons: PlanReason[];
  /** O modo escolhido difere do indicado pela regra (RN-10). */
  outsideCalendar: boolean;
  signalState: SignalState;
  contributionCents: number;
  orders: PlanOrderDto[];
  explanation: {
    aboveTarget: AssetClass[];
    zeroedByMinimum: AssetClass[];
    addedToAnchorCents: number;
  };
  preferences: { minOrderCents: number; roundLotCents: number };
  warnings: PlanWarning[];
  /** Soma do imposto estimado das vendas (RN-15); `null` sem nenhum. */
  estimatedTaxCents: number | null;
};

/** Corpo do 409 `plano-bloqueado`. */
export type PlanBlockedResponse = {
  erro: {
    codigo: "plano-bloqueado";
    mensagem: string;
    bloqueios: PlanBlocker[];
  };
};

/**
 * Aporte sugerido pelo saldo (SPEC-114, RN-27), lido uma vez no servidor ao
 * abrir a tela Plano. Nunca troca o campo sozinho: só o botão "Usar" copia o
 * valor. `null` no lugar do DTO quer dizer "sem conexão no ambiente".
 */
export type ContributionSuggestionDto =
  | {
      status: "available";
      suggestedCents: number;
      availableCashCents: number;
      reserveCents: number;
      dueObligationsCents: number | null;
      obligationsConsidered: boolean;
      /**
       * Alguma obrigação vencida ou próxima não tem valor (RN-30): o desconto
       * usa só o total conhecido e pode ser maior.
       */
      obligationsIncomplete: boolean;
      /** ISO, a data mais antiga das contas que entraram no caixa (RN-26). */
      syncedAt: string;
    }
  | { status: "stale"; syncedAt: string }
  | { status: "no_accounts" };
