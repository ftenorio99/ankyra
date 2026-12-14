import type {
  AlertSeverity,
  FinancialHealthState,
  HealthAlertCode,
  ObligationSource,
  ObligationState,
} from "@ankyra/core";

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
  /** Data da origem do cartão ou do empréstimo (ISO). */
  observedAt: string;
  /**
   * Recurso antigo (mais de 7 dias) ou com a última coleta não autorizada ou
   * com falha (SPEC-118). Vencida ou próxima, fica fora do total.
   */
  outdated: boolean;
};

/** Obrigações de todas as fontes (RN-28). */
export type ObligationsDto = {
  /** `true` quando alguma fonte de obrigações é conhecida. */
  considered: boolean;
  /**
   * Vencidas + próximas com valor e de recurso atualizado; `null` quando não
   * `considered`.
   */
  dueTotalCents: number | null;
  /**
   * Alguma vencida ou próxima está sem valor ou vem de recurso desatualizado
   * (RN-30).
   */
  incomplete: boolean;
  /** Alguma vencida ou próxima vem de recurso desatualizado (SPEC-118). */
  outdated: boolean;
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
  /** Transações lançadas da competência, somadas das contas. */
  postedCount: number;
  /** Lançadas sem categoria (enriquecimento ausente ou interrompido). */
  uncategorizedCount: number;
  /**
   * Todas ou a maioria das lançadas vieram sem categoria: as transferências
   * entre contas próprias não são reconhecidas e podem inflar o mês.
   */
  categoriesUnavailable: boolean;
};

/** Fluxo de caixa do mês corrente e do anterior (SPEC-117). */
export type MonthBlockDto = {
  /** `null` quando nenhuma conta tem total na competência. */
  current: MonthCashFlowDto | null;
  previous: MonthCashFlowDto | null;
};

/**
 * Estado agregado de um recurso entre as conexões do ambiente (SPEC-118):
 * alguma `not_authorized` > alguma `failed` > alguma `ok` > todas nulas
 * (`pending`); `no_connection` sem conexão.
 */
export type ResourceState =
  "ok" | "not_authorized" | "failed" | "pending" | "no_connection";

/** Um alerta de RN-30, com a frase pronta. */
export type HealthAlertDto = {
  code: HealthAlertCode;
  severity: AlertSeverity;
  message: string;
};

/** Estado da saúde financeira (RN-30, SPEC-118). */
export type HealthDto = {
  state: FinancialHealthState;
  /** Do mais grave ao informativo. */
  alerts: HealthAlertDto[];
  resources: {
    accounts: ResourceState;
    creditCards: ResourceState;
    loans: ResourceState;
    transactions: ResourceState;
  };
};

export type FinancesDto = {
  caixa: CashDto;
  cartoes: CardsDto;
  emprestimos: LoansDto;
  mes: MonthBlockDto;
  obrigacoes: ObligationsDto;
  estado: HealthDto;
};

export type FinancesErrorCode = "nao-autenticado" | "banco-indisponivel";
