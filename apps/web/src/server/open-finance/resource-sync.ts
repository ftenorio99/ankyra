import type { Database } from "../../db/client";
import type { PluggyResource, ResourcePage, TransactionPage } from "./client";
import {
  recordResourceStatus,
  type ResourceSaveResult,
} from "./resource-repository";

/**
 * Coleta genérica de um recurso do Open Finance além dos investimentos (SPEC-113):
 * contas e cartões, empréstimos (SPEC-116) e transações (SPEC-117) depois, só
 * acrescentando o seu recurso aqui. Cada recurso tem o próprio estado na conexão
 * (`<recurso>_status`, `<recurso>_synced_at`) e uma falha nele nunca derruba os
 * investimentos nem os outros recursos: `collectResource` nunca lança.
 */

/**
 * Recursos coletados com estado próprio na conexão. `accounts` são as contas de
 * depósito e `credit_cards` os cartões (SPEC-115): vêm da mesma chamada
 * `/accounts`, mas de produtos diferentes na Pluggy.
 */
export type SyncedResource =
  "accounts" | "credit_cards" | "loans" | "transactions";

/** Produto da Pluggy (`item.products`, Connect Token) de cada recurso. */
export const RESOURCE_PRODUCT: Record<SyncedResource, string> = {
  accounts: "ACCOUNTS",
  credit_cards: "CREDIT_CARDS",
  loans: "LOANS",
  transactions: "TRANSACTIONS",
};

/** Chave do recurso em `item.statusDetail`. */
export const RESOURCE_DETAIL_KEY: Record<SyncedResource, string> = {
  accounts: "accounts",
  credit_cards: "creditCards",
  loans: "loans",
  transactions: "transactions",
};

/** Estado gravado em `<recurso>_status`. */
export type ResourceStatus = "ok" | "not_authorized" | "failed";

/** Resultado da coleta de um recurso numa sincronização. */
export type ResourceOutcome =
  | { status: "skipped" }
  | { status: "not_authorized" }
  | { status: "failed"; rateLimited?: true }
  | { status: "ok" | "unchanged" | "stale"; count: number };

// --- Leitura tolerante dos recursos da Pluggy -------------------------------

export function resourceString(
  resource: PluggyResource,
  ...keys: string[]
): string | null {
  for (const key of keys) {
    const value = resource[key];
    if (typeof value === "string" && value.trim()) return value;
  }
  return null;
}

export function resourceBool(
  resource: PluggyResource,
  ...keys: string[]
): boolean | null {
  for (const key of keys) {
    const value = resource[key];
    if (typeof value === "boolean") return value;
  }
  return null;
}

export function resourceDate(
  resource: PluggyResource,
  ...keys: string[]
): Date | null {
  const value = resourceString(resource, ...keys);
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function nestedResource(
  resource: PluggyResource,
  key: string,
): PluggyResource {
  const value = resource[key];
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as PluggyResource)
    : {};
}

// --- Regras por produto ------------------------------------------------------

/**
 * Diz se o produto de `statusDetail[detailKey]` foi coletado: item `UPDATED` com
 * `SUCCESS`, ou `PARTIAL_SUCCESS` com `isUpdated === true` naquele produto. É a
 * regra dos investimentos (SPEC-82/85), generalizada.
 */
export function detailCollected(
  item: PluggyResource,
  detailKey: string,
): boolean {
  if (resourceString(item, "status") !== "UPDATED") return false;
  const executionStatus = resourceString(item, "executionStatus");
  if (executionStatus === "SUCCESS") return true;
  if (executionStatus !== "PARTIAL_SUCCESS") return false;
  const detail = nestedResource(
    nestedResource(item, "statusDetail"),
    detailKey,
  );
  return resourceBool(detail, "isUpdated") === true;
}

/** `productCollected` aplicado ao recurso. */
export function productCollected(
  item: PluggyResource,
  resource: SyncedResource,
): boolean {
  return detailCollected(item, RESOURCE_DETAIL_KEY[resource]);
}

/**
 * Autorização do produto pelo `item.products`: lista sem o produto dá
 * `not_authorized`; com ele, `authorized`; sem a lista, `unknown` (a coleta é
 * tentada e um `403` decide).
 */
export function productAuthorization(
  item: PluggyResource,
  resource: SyncedResource,
): "authorized" | "not_authorized" | "unknown" {
  const products = item.products;
  if (!Array.isArray(products)) return "unknown";
  return products.includes(RESOURCE_PRODUCT[resource])
    ? "authorized"
    : "not_authorized";
}

/**
 * Data da origem do recurso: `statusDetail[chave].lastUpdatedAt` e, na falta
 * dele, `item.lastUpdatedAt`. Nunca `now()`.
 */
export function productSyncedAt(
  item: PluggyResource,
  resource: SyncedResource,
): Date | null {
  const detail = nestedResource(
    nestedResource(item, "statusDetail"),
    RESOURCE_DETAIL_KEY[resource],
  );
  return (
    resourceDate(detail, "lastUpdatedAt") ?? resourceDate(item, "lastUpdatedAt")
  );
}

/** Item pendente ou em erro: o estado da conexão já explica, nada a coletar. */
export function itemNotReady(item: PluggyResource): boolean {
  const status = resourceString(item, "status");
  const executionStatus = resourceString(item, "executionStatus");
  if (executionStatus === "USER_AUTHORIZATION_PENDING") return true;
  if (status === null) return false;
  return (
    status === "UPDATING" ||
    status.startsWith("WAITING_") ||
    status === "LOGIN_ERROR" ||
    status === "OUTDATED"
  );
}

// --- Paginação ---------------------------------------------------------------

/** Paginação incompleta ou inconsistente: o conjunto anterior é preservado. */
export class IncompletePagesError extends Error {
  constructor() {
    super("paginação incompleta do agregador");
    this.name = "IncompletePagesError";
  }
}

/**
 * Todas as páginas, do `page` 1 até `totalPages`, validando metadados e
 * consistência antes de devolver: totais não inteiros ou negativos,
 * `total`/`totalPages` divergentes entre páginas, `id` duplicado ou um total de
 * registros diferente do informado lançam `IncompletePagesError`.
 */
export async function fetchAllPages<R extends PluggyResource = PluggyResource>(
  fetchPage: (
    page: number,
  ) => Promise<{ results: R[]; total: number; totalPages: number }>,
): Promise<R[]> {
  const first = await fetchPage(1);
  const { total, totalPages } = first;
  if (!Number.isInteger(total) || total < 0) throw new IncompletePagesError();
  if (!Number.isInteger(totalPages) || totalPages < 0) {
    throw new IncompletePagesError();
  }

  const results = [...first.results];
  const seen = new Set<string>();
  const register = (resource: PluggyResource): void => {
    const id = resourceString(resource, "id");
    if (id !== null) {
      if (seen.has(id)) throw new IncompletePagesError();
      seen.add(id);
    }
  };
  first.results.forEach(register);

  for (let page = 2; page <= totalPages; page += 1) {
    const next = await fetchPage(page);
    if (next.total !== total || next.totalPages !== totalPages) {
      throw new IncompletePagesError();
    }
    next.results.forEach(register);
    results.push(...next.results);
  }

  if (results.length !== total) throw new IncompletePagesError();
  return results;
}

/** Teto de páginas de transações por conta (500 por página, SPEC-117). */
export const MAX_TRANSACTION_PAGES_PER_ACCOUNT = 20;

/**
 * Todas as páginas de uma listagem por cursor (SPEC-117: `/v2/transactions`),
 * seguindo `after` até vir `null`. Não há `total` a conferir: a completude é
 * chegar ao fim sem erro. Cursor repetido, mais de `maxPages` páginas ou `id`
 * duplicado lançam `IncompletePagesError`.
 */
export async function fetchAllCursorPages(
  fetchPage: (after: string | null) => Promise<TransactionPage>,
  options: { maxPages: number },
): Promise<PluggyResource[]> {
  const results: PluggyResource[] = [];
  const seenIds = new Set<string>();
  const seenCursors = new Set<string>();
  let after: string | null = null;
  for (let page = 1; ; page += 1) {
    if (page > options.maxPages) throw new IncompletePagesError();
    const next: TransactionPage = await fetchPage(after);
    for (const resource of next.results) {
      const id = resourceString(resource, "id");
      if (id !== null) {
        if (seenIds.has(id)) throw new IncompletePagesError();
        seenIds.add(id);
      }
      results.push(resource);
    }
    if (next.after === null) return results;
    if (seenCursors.has(next.after)) throw new IncompletePagesError();
    seenCursors.add(next.after);
    after = next.after;
  }
}

// --- Coleta ------------------------------------------------------------------

function apiStatus(error: unknown): number | undefined {
  return error instanceof Error && error.name === "PluggyApiError"
    ? (error as { status?: number }).status
    : undefined;
}

/** Registro fora do escopo do recurso (ex.: cheque especial nos empréstimos). */
export const IGNORED_RECORD = Symbol("ignored-record");

export type CollectResourceInput<T> = {
  db: Database;
  item: PluggyResource;
  itemId: string;
  connectionId: string;
  resource: SyncedResource;
  /** Uma página do recurso na Pluggy. */
  fetchPage: (page: number) => Promise<ResourcePage>;
  /**
   * Normaliza um registro; `null` = rejeitado (impede a troca do conjunto) e
   * `IGNORED_RECORD` = fora do escopo (não é gravado nem conta como rejeitado).
   */
  normalize: (
    record: PluggyResource,
    observedAt: Date,
  ) => T | null | typeof IGNORED_RECORD;
  /** Grava o conjunto completo sob a trava do item, com monotonicidade. */
  save: (values: T[], observedAt: Date) => Promise<ResourceSaveResult>;
};

/**
 * Decide e executa a coleta de um recurso **sem nunca lançar**. `not_authorized`
 * e `failed` gravam só `<recurso>_status` (e não o rebaixam se o snapshot for
 * anterior ao `<recurso>_synced_at`); o último conjunto válido e o
 * `<recurso>_synced_at` ficam como estão. Erros não carregam dados do recurso.
 */
export async function collectResource<T>(
  input: CollectResourceInput<T>,
): Promise<ResourceOutcome> {
  const { resource } = input;
  const outcomes = await collectResources({
    db: input.db,
    item: input.item,
    itemId: input.itemId,
    connectionId: input.connectionId,
    resources: [resource],
    fetchPage: input.fetchPage,
    classify: () => resource,
    normalize: (_resource, record, observedAt) =>
      input.normalize(record, observedAt),
    save: (_resource, values, observedAt) => input.save(values, observedAt),
  });
  return outcomes[resource] ?? { status: "skipped" };
}

export type CollectResourcesInput<T> = {
  db: Database;
  item: PluggyResource;
  itemId: string;
  connectionId: string;
  /** Sub-recursos servidos pela mesma busca (ex.: contas e cartões). */
  resources: readonly SyncedResource[];
  /** Uma página da busca comum na Pluggy. */
  fetchPage: (page: number) => Promise<ResourcePage>;
  /** Sub-recurso de um registro; `null` = registro rejeitado. */
  classify: (record: PluggyResource) => SyncedResource | null;
  /**
   * Normaliza um registro do sub-recurso; `null` = rejeitado e
   * `IGNORED_RECORD` = fora do escopo (ignorado, sem rejeitar).
   */
  normalize: (
    resource: SyncedResource,
    record: PluggyResource,
    observedAt: Date,
  ) => T | null | typeof IGNORED_RECORD;
  /**
   * Completa o conjunto de um sub-recurso antes da gravação (ex.: as faturas
   * de cada cartão, SPEC-115). Pode buscar na Pluggy: um erro tem o mesmo
   * tratamento do erro da busca, só para aquele sub-recurso, e o conjunto dele
   * não é trocado. Ausente, o conjunto vai como está.
   */
  prepare?: (resource: SyncedResource, values: T[]) => Promise<T[]>;
  /** Grava o conjunto completo de um sub-recurso, sob a trava do item. */
  save: (
    resource: SyncedResource,
    values: T[],
    observedAt: Date,
  ) => Promise<ResourceSaveResult>;
};

/**
 * Coleta vários sub-recursos que vêm da **mesma busca** (SPEC-115: contas de
 * depósito e cartões, ambos de `/accounts`), cada um com o seu produto, o seu
 * estado e a sua monotonicidade. Nunca lança. Regras:
 * - item pendente ou em erro: `skipped` para todos;
 * - produto não autorizado: `not_authorized`, e os registros dele na resposta
 *   são ignorados (o conjunto gravado não muda);
 * - produto não coletado ou sem data da origem: `failed`, sem trocar o conjunto;
 * - sem nenhum sub-recurso a gravar, a busca não acontece;
 * - erro da busca: `403` dá `not_authorized` e os demais erros `failed` para os
 *   que iam ser gravados (`429` marca `rateLimited`); um registro rejeitado dá
 *   `failed` para todos eles;
 * - erro em `prepare` (ex.: faturas do cartão): o mesmo tratamento, só para
 *   aquele sub-recurso.
 */
export async function collectResources<T>(
  input: CollectResourcesInput<T>,
): Promise<Partial<Record<SyncedResource, ResourceOutcome>>> {
  const { item } = input;
  const outcomes: Partial<Record<SyncedResource, ResourceOutcome>> = {};
  if (itemNotReady(item)) {
    for (const resource of input.resources) {
      outcomes[resource] = { status: "skipped" };
    }
    return outcomes;
  }

  // Data do snapshot de cada sub-recurso: também guarda o estado contra
  // rebaixamento por um snapshot mais antigo que o conjunto gravado.
  const observedAt = new Map<SyncedResource, Date | null>(
    input.resources.map((resource) => [
      resource,
      productSyncedAt(item, resource),
    ]),
  );

  const mark = async (
    resource: SyncedResource,
    status: Exclude<ResourceStatus, "ok">,
  ): Promise<void> => {
    try {
      await recordResourceStatus(input.db, {
        itemId: input.itemId,
        connectionId: input.connectionId,
        resource,
        status,
        observedAt: observedAt.get(resource) ?? null,
      });
    } catch {
      // Banco indisponível: nada a registrar; a coleta já é uma falha.
    }
  };
  const fail = async (
    resources: readonly SyncedResource[],
    outcome: ResourceOutcome & {
      status: "not_authorized" | "failed";
    },
  ): Promise<void> => {
    for (const resource of resources) {
      await mark(resource, outcome.status);
      outcomes[resource] = outcome;
    }
  };

  // Decisão por produto antes da busca.
  const pending: SyncedResource[] = [];
  for (const resource of input.resources) {
    if (productAuthorization(item, resource) === "not_authorized") {
      await fail([resource], { status: "not_authorized" });
    } else if (
      !productCollected(item, resource) ||
      observedAt.get(resource) === null
    ) {
      await fail([resource], { status: "failed" });
    } else {
      pending.push(resource);
    }
  }
  if (pending.length === 0) return outcomes;

  // Erro de uma busca na Pluggy: `403` dá `not_authorized`; os demais, `failed`
  // (`429` marca `rateLimited`).
  const failFetch = (
    resources: readonly SyncedResource[],
    error: unknown,
  ): Promise<void> => {
    const status = apiStatus(error);
    if (status === 403) return fail(resources, { status: "not_authorized" });
    return fail(
      resources,
      status === 429
        ? { status: "failed", rateLimited: true }
        : { status: "failed" },
    );
  };

  let records: PluggyResource[];
  try {
    records = await fetchAllPages(input.fetchPage);
  } catch (error) {
    await failFetch(pending, error);
    return outcomes;
  }

  // Separa e normaliza por sub-recurso; um registro rejeitado impede a troca
  // de todos os conjuntos desta busca.
  const values = new Map<SyncedResource, T[]>(
    pending.map((resource) => [resource, []]),
  );
  for (const record of records) {
    let accepted = false;
    try {
      const resource = input.classify(record);
      const bucket = resource === null ? undefined : values.get(resource);
      // Registro de um sub-recurso não autorizado ou que já falhou antes da
      // busca: ignorado, o conjunto dele não muda.
      if (resource !== null && bucket === undefined) continue;
      if (resource !== null && bucket !== undefined) {
        const value = input.normalize(
          resource,
          record,
          observedAt.get(resource) as Date,
        );
        if (value === IGNORED_RECORD) continue;
        if (value !== null) {
          bucket.push(value);
          accepted = true;
        }
      }
    } catch {
      // Tratado como registro rejeitado.
    }
    if (!accepted) {
      await fail(pending, { status: "failed" });
      return outcomes;
    }
  }

  for (const resource of pending) {
    let set = values.get(resource) ?? [];
    if (input.prepare) {
      try {
        set = await input.prepare(resource, set);
      } catch (error) {
        await failFetch([resource], error);
        continue;
      }
    }
    try {
      const saved = await input.save(
        resource,
        set,
        observedAt.get(resource) as Date,
      );
      outcomes[resource] = { status: saved.status, count: saved.count };
    } catch {
      await fail([resource], { status: "failed" });
    }
  }
  return outcomes;
}
