import { classifyAggregatorInvestment } from "@ankyra/core";
import { count } from "drizzle-orm";
import type { Database } from "../../db/client";
import { user } from "../../db/schema";
import type { PluggyConfig } from "./config";
import type { PluggyClient, PluggyResource } from "./client";
import {
  ACCOUNT_KIND_RESOURCE,
  type AccountValues,
  accountResource,
  normalizeAccount,
  withBill,
} from "./accounts";
import { civilDateInSaoPaulo } from "../../lib/civil-date";
import { replaceAccounts } from "./accounts-repository";
import { collectTransactions } from "./cash-flow-sync";
import { normalizeLoan } from "./loans";
import { replaceLoans } from "./loans-repository";
import { convertInvestmentMoney } from "./money";
import {
  ConnectionConflictError,
  findConnectionById,
  recordFailedAcquisition,
  saveAcquisition,
  type ConnectionRow,
  type InvestmentValues,
} from "./repository";
import {
  IGNORED_RECORD,
  collectResource,
  collectResources,
  detailCollected,
  fetchAllPages,
  nestedResource,
  resourceBool,
  resourceDate,
  resourceString,
  type ResourceOutcome,
} from "./resource-sync";

/**
 * Caso de uso da aquisição: valida a propriedade e a origem de um item, classifica
 * a aquisição a partir dos estados oficiais da Pluggy e persiste a conexão e os
 * investimentos (substituindo o conjunto apenas numa aquisição completa).
 */

export class ItemNotFoundError extends Error {
  constructor() {
    super("item não reconhecido pelo agregador");
    this.name = "ItemNotFoundError";
  }
}

export class ItemNotAuthorizedError extends Error {
  constructor() {
    super("item não pertence a este usuário");
    this.name = "ItemNotAuthorizedError";
  }
}

export class EnvironmentIncompatibleError extends Error {
  constructor() {
    super("item incompatível com o ambiente configurado");
    this.name = "EnvironmentIncompatibleError";
  }
}

export class AcquisitionFailedError extends Error {
  constructor(readonly status?: number) {
    super("falha ao adquirir os investimentos");
    this.name = "AcquisitionFailedError";
  }
}

/**
 * Origem do item derivada de `connector.isSandbox`. Exige um booleano válido:
 * ausente, `null` ou tipo inválido é rejeitado (falha segura) em vez de ser
 * interpretado como produção.
 */
function environmentFromConnector(
  connector: PluggyResource,
): "sandbox" | "production" {
  const isSandbox = resourceBool(connector, "isSandbox");
  if (isSandbox === null) throw new EnvironmentIncompatibleError();
  return isSandbox ? "sandbox" : "production";
}

/**
 * Dono do item. O `clientUserId` é a prova de dono que a Pluggy devolve; o MeuPluggy,
 * porém, espelha a conta do titular e não propaga nem aceita o valor (o `PATCH` do item
 * responde `MEU_PLUGGY_ITEM_UPDATE_NOT_ALLOWED`). Como o app é de usuário único (RNF-05),
 * item sem dono é adotado quando existe exatamente um usuário; com mais de um, continua
 * recusado — a regra vale para conexão e reconexão.
 */
export async function assertItemOwnership(
  item: PluggyResource,
  userId: string,
  db: Database,
): Promise<void> {
  const owner = resourceString(item, "clientUserId");
  if (owner === userId) return;
  if (owner === null && (await countUsers(db)) === 1) return;
  throw new ItemNotAuthorizedError();
}

async function countUsers(db: Database): Promise<number> {
  const [row] = await db.select({ total: count() }).from(user);
  return row?.total ?? 0;
}

/**
 * Valida a propriedade e a origem de um item antes de emitir um Connect Token
 * escopado (reconexão). Lança `ItemNotFoundError`, `ItemNotAuthorizedError` ou
 * `EnvironmentIncompatibleError`.
 */
export async function validateItemForToken(
  client: PluggyClient,
  config: PluggyConfig,
  userId: string,
  itemId: string,
  db: Database,
): Promise<void> {
  let item: PluggyResource;
  try {
    item = await client.getItem(itemId);
  } catch (error) {
    if (
      error instanceof Error &&
      error.name === "PluggyApiError" &&
      (error as { status?: number }).status === 404
    ) {
      throw new ItemNotFoundError();
    }
    const status =
      error instanceof Error && error.name === "PluggyApiError"
        ? (error as { status?: number }).status
        : undefined;
    throw new AcquisitionFailedError(status);
  }
  await assertItemOwnership(item, userId, db);
  const environment = environmentFromConnector(
    nestedResource(item, "connector"),
  );
  if (environment !== config.environment) {
    throw new EnvironmentIncompatibleError();
  }
}

export type SyncInput = {
  userId: string;
  itemId: string;
  config: PluggyConfig;
  client: PluggyClient;
  db: Database;
  now?: () => Date;
};

export type SyncResult = {
  connection: ConnectionRow;
  imported: boolean;
  acquired: boolean;
  unchanged: boolean;
  stale: boolean;
  syncedAt: Date | null;
  investments: number;
  rejected: number;
  /** Coleta das contas de depósito (SPEC-113); nunca derruba os investimentos. */
  accounts: ResourceOutcome;
  /** Coleta dos cartões (SPEC-115), da mesma busca das contas. */
  creditCards: ResourceOutcome;
  /** Coleta dos empréstimos (SPEC-116), depois das contas. */
  loans: ResourceOutcome;
  /** Totais do fluxo de caixa do mês (SPEC-117), depois das contas. */
  transactions: ResourceOutcome;
};

/**
 * Identificador textual: aceita texto ou número (a API da Pluggy devolve
 * `connector.id` numérico) e normaliza para texto.
 */
function resourceIdentifier(
  resource: PluggyResource,
  ...keys: string[]
): string | null {
  for (const key of keys) {
    const value = resource[key];
    if (typeof value === "string" && value.trim()) return value;
    if (typeof value === "number" && Number.isFinite(value))
      return String(value);
  }
  return null;
}

function resourceNumber(
  resource: PluggyResource,
  ...keys: string[]
): number | null {
  for (const key of keys) {
    const value = resource[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
  }
  return null;
}

/**
 * Frescor efetivo dos investimentos na origem (`statusDetail.investments.lastUpdatedAt`,
 * com *fallback* para `item.lastUpdatedAt` somente quando comprovada a coleta
 * válida). Nunca fabrica `now()`.
 */
function resolveProviderSyncedAt(
  item: PluggyResource,
  statusDetail: PluggyResource,
  collected: boolean,
): Date | null {
  if (!collected) return null;
  const investmentsDetail = nestedResource(statusDetail, "investments");
  return (
    resourceDate(investmentsDetail, "lastUpdatedAt") ??
    resourceDate(item, "lastUpdatedAt")
  );
}
/**
 * Diz se o produto investimentos foi coletado (aquisição completa): a regra
 * genérica de `resource-sync.ts` aplicada a `statusDetail.investments`.
 */
function investmentsCollected(item: PluggyResource): boolean {
  return detailCollected(item, "investments");
}

/** Normaliza um recurso em investimento; devolve `null` quando é rejeitado. */
function normalizeInvestment(
  resource: PluggyResource,
  observedAt: Date,
): InvestmentValues | null {
  const sourceInvestmentId = resourceString(resource, "id");
  if (!sourceInvestmentId) return null;
  const money = convertInvestmentMoney(resource);
  if (money.rejected) return null;
  const code = resourceString(resource, "code");
  const name = resourceString(resource, "name") ?? "";
  const type = resourceString(resource, "type");
  const subtype = resourceString(resource, "subtype");
  return {
    sourceInvestmentId,
    code,
    isin: resourceString(resource, "isin"),
    name,
    type,
    subtype,
    quantity: resourceNumber(resource, "quantity"),
    balanceCents: money.balanceCents,
    amountOriginalCents: money.amountOriginalCents,
    currencyCode: resourceString(resource, "currencyCode"),
    observedAt,
    classification: classifyAggregatorInvestment({ code, name, type, subtype }),
  };
}

export async function syncConnection(input: SyncInput): Promise<SyncResult> {
  const { userId, itemId, config, client, db } = input;
  const now = input.now ?? (() => new Date());

  // 1. Item + validações (propriedade e origem) antes de qualquer persistência.
  let item: PluggyResource;
  try {
    item = await client.getItem(itemId);
  } catch (error) {
    if (
      error instanceof Error &&
      error.name === "PluggyApiError" &&
      (error as { status?: number }).status === 404
    ) {
      throw new ItemNotFoundError();
    }
    const status =
      error instanceof Error && error.name === "PluggyApiError"
        ? (error as { status?: number }).status
        : undefined;
    throw new AcquisitionFailedError(status);
  }
  await assertItemOwnership(item, userId, db);
  const connector = nestedResource(item, "connector");
  const environment = environmentFromConnector(connector);
  if (environment !== config.environment) {
    throw new EnvironmentIncompatibleError();
  }

  // 2. Classificação da aquisição.
  const status = resourceString(item, "status") ?? "UNKNOWN";
  const executionStatus = resourceString(item, "executionStatus");
  const statusDetail = nestedResource(item, "statusDetail");
  const collected = investmentsCollected(item);

  // Campos da conexão, comuns a todas as tentativas de persistência.
  const baseConnection = {
    environment,
    connectorId: resourceIdentifier(connector, "id"),
    connectorName: resourceString(connector, "name"),
    status,
    executionStatus,
    consentExpiresAt: resourceDate(item, "consentExpiresAt"),
  };

  // 3. Busca e normaliza os investimentos, contando as rejeições.
  const normalized: InvestmentValues[] = [];
  let rejected = 0;
  if (collected) {
    let resources: PluggyResource[];
    try {
      resources = await fetchAllPages((page) =>
        client.listInvestments(itemId, page),
      );
    } catch (error) {
      // Falha na busca: registra a tentativa como não adquirida, preservando o
      // conjunto anterior, antes de propagar o erro — o estado não desaparece
      // após reload.
      await recordFailedAcquisition(db, {
        userId,
        itemId,
        connection: {
          ...baseConnection,
          imported: false,
          lastAcquired: false,
          lastRejected: 0,
        },
      }).catch(() => {
        // Banco indisponível: nada a registrar (limitação documentada).
      });
      const errStatus =
        error instanceof Error && error.name === "PluggyApiError"
          ? (error as { status?: number }).status
          : undefined;
      throw new AcquisitionFailedError(errStatus);
    }
    for (const resource of resources) {
      const value = normalizeInvestment(resource, now());
      if (value === null) rejected += 1;
      else normalized.push(value);
    }
  }

  // 4. `acquired` só quando a coleta foi confirmada e nada foi rejeitado.
  const acquired = collected && rejected === 0;
  const providerSyncedAt = resolveProviderSyncedAt(
    item,
    statusDetail,
    acquired,
  );
  const itemUpdatedAt = resourceDate(item, "lastUpdatedAt");

  // 5. Persistência atômica com monotonicidade: nunca fabrica `now()`.
  const syncedAt = acquired ? providerSyncedAt : null;
  let result: {
    connection: ConnectionRow;
    investments: number;
    unchanged: boolean;
    stale: boolean;
  };
  try {
    result = await saveAcquisition(db, {
      userId,
      itemId,
      connection: {
        ...baseConnection,
        imported: acquired,
        lastAcquired: acquired,
        lastRejected: rejected,
        lastSyncedAt: syncedAt,
      },
      replaceInvestments: acquired,
      investments: normalized,
      itemUpdatedAt,
    });
  } catch (error) {
    // Conflito de identidade/ambiente não é tentativa malsucedida: propaga.
    if (error instanceof ConnectionConflictError) throw error;
    // Gravação falhou, mas o banco pode seguir operacional: registra a
    // tentativa malsucedida (`lastAcquired = false`) sem tocar no último
    // conjunto válido. Com o banco integralmente indisponível, nada é possível.
    await recordFailedAcquisition(db, {
      userId,
      itemId,
      connection: {
        ...baseConnection,
        imported: false,
        lastAcquired: false,
        lastRejected: 0,
      },
    }).catch(() => {
      // Banco indisponível: nada a registrar (limitação documentada).
    });
    throw error;
  }

  // 6. Contas de depósito (SPEC-113) e cartões (SPEC-115), depois dos
  // investimentos e com a conexão gravada: uma só busca em `/accounts`, com
  // estado e troca do conjunto por produto. Os cartões levam a fatura relevante
  // de `GET /bills`, buscada cartão a cartão antes da troca do conjunto: uma
  // falha nela vale só para os cartões. `collectResources` nunca lança: a
  // falha fica em `accounts_status` / `credit_cards_status`.
  const today = civilDateInSaoPaulo(now());
  const outcomes = await collectResources<AccountValues>({
    db,
    item,
    itemId,
    connectionId: result.connection.id,
    resources: ["accounts", "credit_cards"],
    fetchPage: (page) => client.listAccounts(itemId, page),
    classify: accountResource,
    normalize: (resource, record, observedAt) => {
      const value = normalizeAccount(record, observedAt);
      return value && ACCOUNT_KIND_RESOURCE[value.kind] === resource
        ? value
        : null;
    },
    prepare: async (resource, values) => {
      if (resource !== "credit_cards") return values;
      const cards: AccountValues[] = [];
      // Em sequência: um `429` interrompe as demais buscas.
      for (const card of values) {
        const bills = await fetchAllPages((page) =>
          client.listBills(card.sourceAccountId, page),
        );
        cards.push(withBill(card, bills, today));
      }
      return cards;
    },
    save: (resource, values, observedAt) =>
      replaceAccounts(db, {
        userId,
        itemId,
        connectionId: result.connection.id,
        kind: resource === "credit_cards" ? "credit_card" : "deposit",
        observedAt,
        accounts: values,
      }),
  });
  const accounts = outcomes.accounts ?? { status: "skipped" };
  const creditCards = outcomes.credit_cards ?? { status: "skipped" };

  // 7. Empréstimos (SPEC-116), depois das contas. Com a Pluggy limitando as
  // chamadas (`429` em `/accounts`), não são tentados nesta execução.
  const accountsRateLimited =
    (accounts.status === "failed" && accounts.rateLimited === true) ||
    (creditCards.status === "failed" && creditCards.rateLimited === true);
  const loans: ResourceOutcome = accountsRateLimited
    ? { status: "skipped" }
    : await collectResource({
        db,
        item,
        itemId,
        connectionId: result.connection.id,
        resource: "loans",
        fetchPage: (page) => client.listLoans(itemId, page),
        normalize: (record, observedAt) => {
          const value = normalizeLoan(record, observedAt);
          return value === "ignored" ? IGNORED_RECORD : value;
        },
        save: (values, observedAt) =>
          replaceLoans(db, {
            userId,
            itemId,
            connectionId: result.connection.id,
            observedAt,
            loans: values,
          }),
      });

  // 8. Transações (SPEC-117): totais do fluxo de caixa do mês sobre o último
  // conjunto válido de contas de depósito, mesmo que a etapa das contas tenha
  // falhado agora. Depois de um `429` (nas contas ou nos empréstimos) não são
  // tentadas: o lote já vai parar.
  const rateLimited =
    accountsRateLimited ||
    (loans.status === "failed" && loans.rateLimited === true);
  const transactions: ResourceOutcome = rateLimited
    ? { status: "skipped" }
    : await collectTransactions({
        db,
        client,
        item,
        itemId,
        userId,
        connectionId: result.connection.id,
        now: now(),
      });

  // A conexão devolvida reflete o estado dos recursos depois da coleta.
  const connection =
    accounts.status === "skipped" &&
    creditCards.status === "skipped" &&
    loans.status === "skipped" &&
    transactions.status === "skipped"
      ? result.connection
      : ((await findConnectionById(db, result.connection.id).catch(
          () => null,
        )) ?? result.connection);

  return {
    connection,
    imported: result.connection.imported,
    acquired: acquired && !result.stale,
    unchanged: result.unchanged,
    stale: result.stale,
    syncedAt: result.stale ? null : providerSyncedAt,
    investments: result.investments,
    rejected,
    accounts,
    creditCards,
    loans,
    transactions,
  };
}
