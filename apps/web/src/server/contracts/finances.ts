import type { ObligationSource, ObligationState } from "@ankyra/core";

/**
 * Contrato de `GET /api/financas` (épico 9). Cada spec do épico acrescenta o
 * seu bloco ao mesmo DTO: `caixa` (SPEC-113), depois `cartoes`, `emprestimos`,
 * `mes`, `obrigacoes` e `estado`. Blocos com nome em português, chaves internas
 * em inglês, dinheiro em centavos. Nunca lista contas individuais.
 */

/** Caixa disponível (RN-26). */
export type CashDto = {
  /** Soma das contas que entraram, nunca abaixo de zero. */
  totalCents: number;
  /** Data da origem da conta mais antiga que entrou (ISO); `null` sem conta. */
  syncedAt: string | null;
  /** `true` quando a conta mais antiga passou de 7 dias. */
  stale: boolean;
  /** Quantas contas entraram no total. */
  accounts: number;
};

/** Um cartão de crédito (RF-71, RN-28). Nunca o id da Pluggy nem o número. */
export type CardDto = {
  /** `uuid` interno da conta. */
  id: string;
  /** Nome do produto (ex.: "Cartão de crédito"). */
  name: string;
  /**
   * Limite usado (o `balance` do cartão no Open Finance), nunca negativo; inclui
   * as parcelas futuras, por isso não é a fatura. `null` = não informado.
   */
  usedLimitCents: number | null;
  creditLimitCents: number | null;
  /** Uso do limite (limite usado ÷ limite) em pontos-base (8000 = 80,00%). */
  usageBasisPoints: number | null;
  /**
   * Fatura a vencer (a fechada relevante, de `GET /bills`): valor ainda devido,
   * nunca negativo. `null` = sem fatura ou valor não informado.
   */
  billCents: number | null;
  /** Valor total dessa fatura, nunca negativo; `null` = sem fatura ou não informado. */
  billTotalCents: number | null;
  /** Vencimento da fatura, `AAAA-MM-DD`; `null` = sem fatura. */
  dueDate: string | null;
  /** Fechamento da fatura, `AAAA-MM-DD`; `null` = sem fatura ou não informado. */
  closingDate: string | null;
  /** Estado da fatura (RN-28); `no_date` sem fatura, `settled` quitada. */
  state: ObligationState;
  /** Data da origem do cartão (ISO). */
  observedAt: string;
};

/** Cartões de crédito das conexões do ambiente (SPEC-115). */
export type CardsDto = {
  items: CardDto[];
};

/** Uma obrigação de RN-28 (fatura de cartão; parcela de empréstimo na SPEC-116). */
export type ObligationItemDto = {
  source: ObligationSource;
  name: string;
  /** Valor devido; `null` = não informado. */
  amountCents: number | null;
  dueDate: string | null;
  state: ObligationState;
};

/** Obrigações de todas as fontes (RN-28). */
export type ObligationsDto = {
  /** `true` quando alguma fonte de obrigações é conhecida. */
  considered: boolean;
  /** Vencidas + próximas com valor; `null` quando não `considered`. */
  dueTotalCents: number | null;
  /** Alguma vencida ou próxima está sem valor (RN-30). */
  incomplete: boolean;
  /** Por vencimento crescente (sem data no fim) e nome; nunca as quitadas. */
  items: ObligationItemDto[];
};

export type FinancesDto = {
  caixa: CashDto;
  cartoes: CardsDto;
  obrigacoes: ObligationsDto;
};

export type FinancesErrorCode = "nao-autenticado" | "banco-indisponivel";
