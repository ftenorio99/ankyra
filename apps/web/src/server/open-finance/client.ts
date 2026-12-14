import { z } from "zod";
import type { PluggyConfig } from "./config";

/**
 * Cliente HTTP da Pluggy, portado e adaptado do sistema anterior, com `fetch`
 * injetável para os testes. Só as operações necessárias: autenticar (API key),
 * criar Connect Token, ler um item e listar investimentos, contas, faturas de
 * cartão e empréstimos (paginados) e transações (por cursor).
 */

/**
 * Produtos pedidos no Connect Token (SPEC-113): todos os do épico 9 de uma vez,
 * para o usuário autorizar uma só vez. Pedir não grava nada: cada recurso só é
 * gravado pela spec que o usa (minimização, ADR 0011).
 */
export const REQUESTED_PRODUCTS = [
  "INVESTMENTS",
  "ACCOUNTS",
  "CREDIT_CARDS",
  "TRANSACTIONS",
  "LOANS",
] as const;

export type PluggyResource = Record<string, unknown>;

export type ConnectTokenInput = {
  itemId?: string;
  clientUserId?: string;
};

/** Uma página de uma listagem paginada da Pluggy. */
export type ResourcePage = {
  results: PluggyResource[];
  total: number;
  totalPages: number;
};

export type InvestmentPage = ResourcePage;
export type AccountPage = ResourcePage;
export type LoanPage = ResourcePage;

/** Uma página de transações por cursor (SPEC-117): `after` = próximo cursor. */
export type TransactionPage = {
  results: PluggyResource[];
  after: string | null;
};

/** Janela e cursor de `listTransactions`; datas civis `AAAA-MM-DD`. */
export type TransactionQuery = {
  dateFrom: string;
  dateTo: string;
  after?: string | null;
};

/**
 * Uma fatura fechada de cartão (`GET /bills`, produto `CREDIT_CARDS`), validada
 * com Zod. Só os campos que as regras usam; os demais passam sem validação. Os
 * valores vêm em reais com casas decimais (a conversão para centavos é de
 * `money.ts`); as datas, em ISO (`AAAA-MM-DDT...`).
 */
const billPaymentSchema = z.looseObject({
  amount: z.number().finite().nullish(),
  paymentDate: z.string().nullish(),
  currencyCode: z.string().nullish(),
});
const billSchema = z.looseObject({
  id: z.string().min(1),
  dueDate: z.string().min(1),
  billClosingDate: z.string().nullish(),
  totalAmount: z.number().finite().nullish(),
  totalAmountCurrencyCode: z.string().nullish(),
  payments: z.array(billPaymentSchema).nullish(),
});
const billPageSchema = z.object({
  results: z.array(billSchema),
  total: z.number().int().nonnegative(),
  totalPages: z.number().int().nonnegative(),
});

export type PluggyBill = z.infer<typeof billSchema>;
export type BillPage = z.infer<typeof billPageSchema>;

export class PluggyApiError extends Error {
  readonly code = "PLUGGY_API_ERROR";
  constructor(
    readonly operation: string,
    readonly status: number,
  ) {
    super(`Pluggy request failed for ${operation} with status ${status}`);
    this.name = "PluggyApiError";
  }
}

export class PluggyResponseError extends Error {
  readonly code = "PLUGGY_RESPONSE_INVALID";
  constructor(readonly operation: string) {
    super(`Pluggy response is invalid for ${operation}`);
    this.name = "PluggyResponseError";
  }
}

const apiKeySchema = z.object({ apiKey: z.string().min(1) });
const connectTokenSchema = z.object({ accessToken: z.string().min(1) });
const itemSchema = z.record(z.string(), z.unknown());
const resourcePageSchema = z.object({
  results: z.array(z.record(z.string(), z.unknown())),
  total: z.number().int().nonnegative(),
  totalPages: z.number().int().nonnegative(),
});

const transactionPageSchema = z.object({
  results: z.array(z.record(z.string(), z.unknown())),
  next: z.string().nullable(),
});

// A API key vale 2 h; guardamos com uma margem para não usá-la expirada.
const API_KEY_TTL_MS = 1_800_000; // 30 min de segurança dentro das 2 h

type FetchLike = typeof fetch;

export class PluggyClient {
  private apiKeyCache: { value: string; expiresAt: number } | null = null;

  constructor(
    private readonly config: PluggyConfig,
    private readonly fetchImpl: FetchLike = fetch,
    private readonly now: () => number = () => Date.now(),
  ) {}

  private async apiKey(): Promise<string> {
    if (this.apiKeyCache && this.apiKeyCache.expiresAt > this.now()) {
      return this.apiKeyCache.value;
    }
    const response = await this.fetchImpl(`${this.config.apiBaseUrl}/auth`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        clientId: this.config.clientId,
        clientSecret: this.config.clientSecret,
      }),
    });
    if (!response.ok) {
      throw new PluggyApiError("create api key", response.status);
    }
    const parsed = apiKeySchema.safeParse(await response.json());
    if (!parsed.success) throw new PluggyResponseError("create api key");
    this.apiKeyCache = {
      value: parsed.data.apiKey,
      expiresAt: this.now() + API_KEY_TTL_MS,
    };
    return parsed.data.apiKey;
  }

  private async request(
    operation: string,
    path: string,
    init: RequestInit,
    schema: z.ZodType,
  ): Promise<unknown> {
    const key = await this.apiKey();
    const response = await this.fetchImpl(`${this.config.apiBaseUrl}${path}`, {
      ...init,
      headers: { ...init.headers, "X-API-KEY": key },
    });
    if (!response.ok) throw new PluggyApiError(operation, response.status);
    const parsed = schema.safeParse(await response.json());
    if (!parsed.success) throw new PluggyResponseError(operation);
    return parsed.data;
  }

  /** Cria um Connect Token de escopo restrito (30 min). */
  async createConnectToken(input: ConnectTokenInput = {}): Promise<string> {
    const options: Record<string, string> = {};
    if (input.clientUserId) options.clientUserId = input.clientUserId;
    const payload: Record<string, unknown> = {
      products: [...REQUESTED_PRODUCTS],
    };
    if (input.itemId) payload.itemId = input.itemId;
    if (Object.keys(options).length > 0) payload.options = options;
    const data = (await this.request(
      "create connect token",
      "/connect_token",
      { method: "POST", body: JSON.stringify(payload) },
      connectTokenSchema,
    )) as { accessToken: string };
    return data.accessToken;
  }

  /** Recupera o item (conexão) por id. */
  async getItem(itemId: string): Promise<PluggyResource> {
    return (await this.request(
      "get item",
      `/items/${encodeURIComponent(itemId)}`,
      { method: "GET" },
      itemSchema,
    )) as PluggyResource;
  }

  /** Lista uma página de investimentos de um item. */
  async listInvestments(
    itemId: string,
    page: number,
    pageSize = 500,
  ): Promise<InvestmentPage> {
    const query = new URLSearchParams({
      itemId,
      page: String(page),
      pageSize: String(pageSize),
    });
    return (await this.request(
      "list investments",
      `/investments?${query.toString()}`,
      { method: "GET" },
      resourcePageSchema,
    )) as InvestmentPage;
  }

  /** Lista uma página de contas (depósito e cartão) de um item. */
  async listAccounts(
    itemId: string,
    page: number,
    pageSize = 500,
  ): Promise<AccountPage> {
    const query = new URLSearchParams({
      itemId,
      page: String(page),
      pageSize: String(pageSize),
    });
    return (await this.request(
      "list accounts",
      `/accounts?${query.toString()}`,
      { method: "GET" },
      resourcePageSchema,
    )) as AccountPage;
  }

  /**
   * Lista uma página das faturas fechadas de um cartão (SPEC-115). A Pluggy só
   * devolve ciclos fechados, do mais novo para o mais antigo, sem filtro de mês.
   */
  async listBills(
    accountId: string,
    page = 1,
    pageSize = 500,
  ): Promise<BillPage> {
    const query = new URLSearchParams({
      accountId,
      page: String(page),
      pageSize: String(pageSize),
    });
    return (await this.request(
      "list bills",
      `/bills?${query.toString()}`,
      { method: "GET" },
      billPageSchema,
    )) as BillPage;
  }

  /** Lista uma página de empréstimos de um item (SPEC-116). */
  async listLoans(
    itemId: string,
    page: number,
    pageSize = 500,
  ): Promise<LoanPage> {
    const query = new URLSearchParams({
      itemId,
      page: String(page),
      pageSize: String(pageSize),
    });
    return (await this.request(
      "list loans",
      `/loans?${query.toString()}`,
      { method: "GET" },
      resourcePageSchema,
    )) as LoanPage;
  }

  /**
   * Lista uma página de transações de uma conta por cursor (SPEC-117):
   * `GET /v2/transactions`. O endpoint por página (`/transactions`) é removido
   * pela Pluggy em 31/12/2026. O cursor seguinte é extraído de `next` (uma
   * query string relativa, `?accountId=…&after=…`, sem host nem caminho) por
   * `URLSearchParams`, já decodificado, nunca concatenado cru. Quem decide o
   * tamanho da página é o servidor (500): a API recusa com `400` parâmetros
   * fora da lista documentada (`pageSize`, `page`, `from`, `to`...), por isso
   * só vão `accountId`, `dateFrom`, `dateTo` e `after`.
   */
  async listTransactions(
    accountId: string,
    query: TransactionQuery,
  ): Promise<TransactionPage> {
    const operation = "list transactions";
    const params = new URLSearchParams({
      accountId,
      dateFrom: query.dateFrom,
      dateTo: query.dateTo,
    });
    if (query.after) params.set("after", query.after);
    const data = (await this.request(
      operation,
      `/v2/transactions?${params.toString()}`,
      { method: "GET" },
      transactionPageSchema,
    )) as { results: PluggyResource[]; next: string | null };
    if (data.next === null) return { results: data.results, after: null };
    const raw = data.next.includes("?")
      ? data.next.slice(data.next.indexOf("?") + 1)
      : data.next;
    const after = new URLSearchParams(raw).get("after");
    if (!after) throw new PluggyResponseError(operation);
    return { results: data.results, after };
  }
}
