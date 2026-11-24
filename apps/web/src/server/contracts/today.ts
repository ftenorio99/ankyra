import type {
  BlockId,
  Competence,
  MonthCompletion,
  PlanBlocker,
  PlanWarning,
  SignalState,
} from "@ankyra/core";

/** Estado do sinal na tela Hoje; `unavailable` quando a série não cobre `fim`. */
export type TodaySignalState = SignalState | "unavailable";

/**
 * Dados da tela Hoje (`GET /api/hoje`, SPEC-48). A rota devolve chaves e
 * números: o texto da interface é montado na tela, não aqui.
 */
export type TodayView = {
  /** Mês que o plano cobre (`alvo`), `AAAA-MM`. */
  competence: Competence;
  /** Último mês fechado (`fim`), `AAAA-MM`. */
  end: Competence;
  completion: MonthCompletion;
  blockers: PlanBlocker[];
  warnings: PlanWarning[];
  /** Soma das posições com classe, em centavos (RN-13). */
  totalCents: number;
  /** Mês da janela de 36 (RN-18); `null` antes do início da janela. */
  window: { month: number; of: number } | null;
  /** Os quatro blocos na ordem da tela; `null` com total 0. Pesos em fração. */
  blocks: Array<{
    id: BlockId;
    currentWeight: number;
    targetWeight: number;
  }> | null;
  signal: {
    state: TodaySignalState;
    lastChange: string | null;
    changePp: number | null;
    monthsSince: number | null;
  };
  /** Data do último ponto da série da Selic, ou `null` com a série vazia. */
  selicLastDate: string | null;
  /** Próxima reunião do Copom; `null` depois da última cadastrada. */
  nextCopom: {
    start: string;
    end: string;
    /** Reunião em andamento na data de hoje (inclusive o último dia). */
    inProgress: boolean;
  } | null;
  /** Próximo fechamento de trimestre, `AAAA-MM`. */
  nextRebalancing: Competence;
  hasPositions: boolean;
};
