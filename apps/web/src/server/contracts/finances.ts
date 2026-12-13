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
  /** Fatura aberta, nunca negativa; `null` = não informada. */
  openBillCents: number | null;
  creditLimitCents: number | null;
  /** Uso do limite em pontos-base (8000 = 80,00%); `null` = não informado. */
  usageBasisPoints: number | null;
  /** Vencimento da fatura, `AAAA-MM-DD`; `null` = sem data. */
  dueDate: string | null;
  state: ObligationState;
  /** Data da origem do cartão (ISO). */
  observedAt: string;
};

/** Cartões de crédito das conexões do ambiente (SPEC-115). */
export type CardsDto = {
  items: CardDto[];
};

/** Campo ausente de um empréstimo incompleto (RN-30). */
export type LoanMissingFieldDto =
  "outstanding_balance" | "installment" | "next_due_date";

/** Um empréstimo (RF-72). Nunca o id da Pluggy nem o número do contrato. */
export type LoanItemDto = {
  /** `uuid` interno do empréstimo. */
  id: string;
  productName: string;
  /** Saldo devedor; `null` = não informado. */
  outstandingBalanceCents: number | null;
  /** Parcela; `null` = não informada. */
  installmentCents: number | null;
  /** Próximo vencimento, `AAAA-MM-DD`; `null` = não informado. */
  nextDueDate: string | null;
  /** Vencimento final do contrato, `AAAA-MM-DD`. */
  maturityDate: string | null;
  /** Taxa anual em fração (`0.6` = 60% a.a.). */
  interestRate: number | null;
  /** Saldo devedor zero. */
  settled: boolean;
  /** Campos ausentes, na ordem fixa; vazio = completo. */
  missing: LoanMissingFieldDto[];
};

/** Empréstimos das conexões do ambiente (SPEC-116). */
export type LoansDto = {
  state: "unavailable" | "none" | "complete" | "incomplete";
  /** Texto fixo do estado; `null` quando completo. */
  notice: string | null;
  /** Alguma conexão precisa autorizar empréstimos. */
  authorizationNeeded: boolean;
  /** Data da origem do empréstimo mais antigo (ISO); `null` sem empréstimo. */
  syncedAt: string | null;
  /** Soma dos saldos devedores; `null` quando algum falta. */
  totalOutstandingCents: number | null;
  /** Soma das parcelas dos não quitados; `null` quando alguma falta. */
  totalInstallmentCents: number | null;
  incompleteCount: number;
  /** Por próximo vencimento (nulos no fim) e nome do produto. */
  items: LoanItemDto[];
};

/** Uma obrigação de RN-28 (fatura de cartão ou parcela de empréstimo). */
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

/** Fluxo de caixa de uma competência (RN-29), somado em todas as contas. */
export type MonthCashFlowDto = {
  /** `AAAA-MM`. */
  competence: string;
  inflowCents: number;
  outflowCents: number;
  /** Entradas − saídas; pode ser negativo. */
  resultCents: number;
  /** Contas com total nesta competência. */
  accounts: number;
  /** Menor data da origem entre essas contas (ISO). */
  syncedAt: string | null;
};

/** Fluxo de caixa do mês corrente e do anterior (SPEC-117). */
export type MonthBlockDto = {
  /** `null` quando nenhuma conta tem total na competência. */
  current: MonthCashFlowDto | null;
  previous: MonthCashFlowDto | null;
};

export type FinancesDto = {
  caixa: CashDto;
  cartoes: CardsDto;
  emprestimos: LoansDto;
  mes: MonthBlockDto;
  obrigacoes: ObligationsDto;
};

export type FinancesErrorCode = "nao-autenticado" | "banco-indisponivel";
