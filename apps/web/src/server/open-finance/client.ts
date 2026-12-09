import { z } from "zod";
import type { PluggyConfig } from "./config";

/**
 * Cliente HTTP da Pluggy, portado e adaptado do sistema anterior, com `fetch`
 * injetável para os testes. Só as operações necessárias à story 7.1: autenticar
 * (API key), criar Connect Token, ler um item e listar investimentos (paginado).
 */

export type PluggyResource = Record<string, unknown>;

export type ConnectTokenInput = {
  itemId?: string;
  clientUserId?: string;
};

export type InvestmentPage = {
  results: PluggyResource[];
  total: number;
  totalPages: number;
};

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
const investmentsPageSchema = z.object({
  results: z.array(z.record(z.string(), z.unknown())),
  total: z.number().int().nonnegative(),
  totalPages: z.number().int().nonnegative(),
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
    const payload: Record<string, unknown> = {};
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

  /** Solicita nova coleta assíncrona do item no provedor (`PATCH /items/{id}`). */
  async updateItem(itemId: string): Promise<PluggyResource> {
    return (await this.request(
      "update item",
      `/items/${encodeURIComponent(itemId)}`,
      { method: "PATCH", body: JSON.stringify({}) },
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
      investmentsPageSchema,
    )) as InvestmentPage;
  }
}
