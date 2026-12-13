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

export type FinancesDto = {
  caixa: CashDto;
};

export type FinancesErrorCode = "nao-autenticado" | "banco-indisponivel";
