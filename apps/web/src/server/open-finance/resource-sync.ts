import type { Database } from "../../db/client";
import type { PluggyResource, ResourcePage } from "./client";
import {
  recordResourceStatus,
  type ResourceSaveResult,
} from "./resource-repository";

/**
 * Coleta genérica de um recurso do Open Finance além dos investimentos (SPEC-113):
 * contas agora; empréstimos (SPEC-116) e transações (SPEC-117) depois, só
 * acrescentando o seu recurso aqui. Cada recurso tem o próprio estado na conexão
 * (`<recurso>_status`, `<recurso>_synced_at`) e uma falha nele nunca derruba os
 * investimentos nem os outros recursos: `collectResource` nunca lança.
 */

/** Recursos coletados com estado próprio na conexão. */
export type SyncedResource = "accounts";

/** Produto da Pluggy (`item.products`, Connect Token) de cada recurso. */
export const RESOURCE_PRODUCT: Record<SyncedResource, string> = {
  accounts: "ACCOUNTS",
};

/** Chave do recurso em `item.statusDetail`. */
export const RESOURCE_DETAIL_KEY: Record<SyncedResource, string> = {
  accounts: "accounts",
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
export async function fetchAllPages(
  fetchPage: (page: number) => Promise<ResourcePage>,
): Promise<PluggyResource[]> {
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

// --- Coleta ------------------------------------------------------------------

function apiStatus(error: unknown): number | undefined {
  return error instanceof Error && error.name === "PluggyApiError"
    ? (error as { status?: number }).status
    : undefined;
}

export type CollectResourceInput<T> = {
  db: Database;
  item: PluggyResource;
  itemId: string;
  connectionId: string;
  resource: SyncedResource;
  /** Uma página do recurso na Pluggy. */
  fetchPage: (page: number) => Promise<ResourcePage>;
  /** Normaliza um registro; `null` = rejeitado (impede a troca do conjunto). */
  normalize: (record: PluggyResource, observedAt: Date) => T | null;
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
  const { item, resource } = input;
  if (itemNotReady(item)) return { status: "skipped" };
  // Data do snapshot: também guarda o estado contra rebaixamento por um
  // snapshot mais antigo que o conjunto gravado.
  const observedAt = productSyncedAt(item, resource);

  const mark = async (status: Exclude<ResourceStatus, "ok">): Promise<void> => {
    try {
      await recordResourceStatus(input.db, {
        itemId: input.itemId,
        connectionId: input.connectionId,
        resource,
        status,
        observedAt,
      });
    } catch {
      // Banco indisponível: nada a registrar; a coleta já é uma falha.
    }
  };

  if (productAuthorization(item, resource) === "not_authorized") {
    await mark("not_authorized");
    return { status: "not_authorized" };
  }
  if (!productCollected(item, resource)) {
    await mark("failed");
    return { status: "failed" };
  }
  if (observedAt === null) {
    await mark("failed");
    return { status: "failed" };
  }

  let records: PluggyResource[];
  try {
    records = await fetchAllPages(input.fetchPage);
  } catch (error) {
    const status = apiStatus(error);
    if (status === 403) {
      await mark("not_authorized");
      return { status: "not_authorized" };
    }
    await mark("failed");
    return status === 429
      ? { status: "failed", rateLimited: true }
      : { status: "failed" };
  }

  const values: T[] = [];
  for (const record of records) {
    let value: T | null;
    try {
      value = input.normalize(record, observedAt);
    } catch {
      value = null;
    }
    if (value === null) {
      await mark("failed");
      return { status: "failed" };
    }
    values.push(value);
  }

  try {
    const saved = await input.save(values, observedAt);
    return { status: saved.status, count: saved.count };
  } catch {
    await mark("failed");
    return { status: "failed" };
  }
}
