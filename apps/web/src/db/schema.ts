import {
  bigint,
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

// Tabelas do Better Auth (nomes em inglês, colunas em snake_case).
export const user = pgTable(
  "user",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    emailVerified: boolean("email_verified").notNull().default(false),
    image: text("image"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  // Uma linha só: impede o segundo usuário, mesmo em corrida (ADR 0009).
  () => [uniqueIndex("single_user").on(sql`(true)`)],
);

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (table) => [index("session_user_id_idx").on(table.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", {
      withTimezone: true,
    }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", {
      withTimezone: true,
    }),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("account_user_id_idx").on(table.userId)],
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("verification_identifier_idx").on(table.identifier)],
);

// Limite de tentativas de entrada, guardado em banco para sobreviver a reinício.
export const rateLimit = pgTable("rate_limit", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

// Preferências: uma linha por usuário. Dinheiro em centavos (ADR 0007).
export const preferences = pgTable(
  "preferences",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    theme: text("theme").notNull().default("system"),
    defaultContributionCents: bigint("default_contribution_cents", {
      mode: "number",
    })
      .notNull()
      .default(500000),
    minOrderCents: bigint("min_order_cents", { mode: "number" })
      .notNull()
      .default(10000),
    roundLotCents: bigint("round_lot_cents", { mode: "number" })
      .notNull()
      .default(1000),
    methodologyVersion: text("methodology_version").notNull().default("v1"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    // Reserva (SPEC-114): valor que fica na conta e sai do aporte sugerido
    // pelo saldo (RN-27). Negativa aumentaria a sugestão, por isso o CHECK.
    reserveCents: bigint("reserve_cents", { mode: "number" })
      .notNull()
      .default(0),
  },
  (table) => [
    check(
      "preferences_reserve_cents_non_negative",
      sql`${table.reserveCents} >= 0`,
    ),
  ],
);

// Chaves de API pessoais (SPEC-95, ADR 0012). Só o SHA-256 da chave é guardado:
// o valor completo aparece uma única vez, na criação. Revogar preenche
// `revoked_at` e mantém a linha. O único escopo é `read`.
export const apiKeys = pgTable(
  "api_keys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    prefix: text("prefix").notNull(),
    keyHash: text("key_hash").notNull().unique(),
    scope: text("scope").notNull().default("read"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (table) => [
    check("api_keys_scope_read", sql`${table.scope} = 'read'`),
    index("api_keys_user_id_idx").on(table.userId),
  ],
);

// Meta Selic diária (série 432 do SGS). O valor é `numeric(6,2)` e trafega como
// texto do começo ao fim, sem passar por ponto flutuante.
export const selicTarget = pgTable("selic_target", {
  date: date("date", { mode: "string" }).primaryKey(),
  value: numeric("value", { precision: 6, scale: 2 }).notNull(),
});

// Frescor de cada fonte de dados de mercado: uma linha por fonte. A lista de
// fontes vale no código (`DATA_SOURCES`), sem `CHECK`, para as próximas fontes
// não precisarem de migração. `error` guarda só um código curto.
export const sourceFreshness = pgTable("source_freshness", {
  source: text("source").primaryKey(),
  lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
  lastAttemptAt: timestamp("last_attempt_at", { withTimezone: true }),
  coversUntil: date("covers_until", { mode: "string" }),
  error: text("error"),
});

// Expectativas da Selic do Focus por reunião do Copom: todas as reuniões de cada
// pesquisa gravada. Só informativo (RN-20). A mediana é `numeric(8,4)` e trafega
// como texto, sem passar por ponto flutuante.
export const focusSelic = pgTable(
  "focus_selic",
  {
    surveyDate: date("survey_date", { mode: "string" }).notNull(),
    meeting: text("meeting").notNull(),
    median: numeric("median", { precision: 8, scale: 4 }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.surveyDate, table.meeting] })],
);

// Retornos mensais por classe e pelo dólar (retornos_mensais do modelo de dados).
// `value` é fração (`0.0123` é 1,23%), em `double precision`, como o cálculo.
// A lista de classes vale no código (`RETURN_SERIES`), sem `CHECK`, para uma
// metodologia v2 não exigir migração. O formato de `competence` tem `CHECK`.
export const monthlyReturns = pgTable(
  "monthly_returns",
  {
    competence: text("competence").notNull(),
    assetClass: text("asset_class").notNull(),
    value: doublePrecision("value").notNull(),
    source: text("source").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.competence, table.assetClass] }),
    check(
      "monthly_returns_competence_format",
      sql`${table.competence} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`,
    ),
  ],
);

// Indicadores de mercado do termômetro (RF-36): a PTAX de fim de mês e o IPCA
// em 12 meses, por competência. Só informativos (RN-20): ficam fora de
// `monthly_returns` para nenhum deles chegar ao cálculo. O valor é
// `numeric(10,4)` e trafega como texto, sem passar por ponto flutuante. A lista
// de indicadores vale no código (`MARKET_INDICATORS`), sem `CHECK`.
export const marketIndicators = pgTable(
  "market_indicators",
  {
    competence: text("competence").notNull(),
    indicator: text("indicator").notNull(),
    value: numeric("value", { precision: 10, scale: 4 }).notNull(),
    source: text("source").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.competence, table.indicator] }),
    check(
      "market_indicators_competence_format",
      sql`${table.competence} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`,
    ),
  ],
);

// Posições do usuário (posicoes do modelo de dados). Dinheiro em centavos
// (ADR 0007). Nascem com `origin` e `mapping` para o CSV e o Open Finance
// entrarem sem migração (ADR 0005). A lista de classes vale no código
// (`ASSET_CLASSES`), sem `CHECK`, como em `monthly_returns`. Sem índice único
// em código: a repetição é barrada no `PUT`, com normalização de espaços.
export const positions = pgTable(
  "positions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    description: text("description").notNull().default(""),
    assetClass: text("asset_class"),
    mapping: text("mapping").notNull(),
    valueCents: bigint("value_cents", { mode: "number" }).notNull(),
    quantity: numeric("quantity"),
    averagePriceCents: bigint("average_price_cents", { mode: "number" }),
    quantitySource: text("quantity_source"),
    averagePriceSource: text("average_price_source"),
    origin: text("origin").notNull().default("manual"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("positions_user_id_idx").on(table.userId),
    check(
      "positions_code_length",
      sql`length(btrim(${table.code})) BETWEEN 1 AND 60`,
    ),
    check(
      "positions_mapping_values",
      sql`${table.mapping} IN ('automatic', 'manual', 'pending')`,
    ),
    check(
      "positions_automatic_has_class",
      sql`${table.mapping} <> 'automatic' OR ${table.assetClass} IS NOT NULL`,
    ),
    check(
      "positions_pending_without_class",
      sql`${table.mapping} <> 'pending' OR ${table.assetClass} IS NULL`,
    ),
    check("positions_value_non_negative", sql`${table.valueCents} >= 0`),
    check(
      "positions_average_price_positive",
      sql`${table.averagePriceCents} IS NULL OR ${table.averagePriceCents} > 0`,
    ),
    check(
      "positions_origin_values",
      sql`${table.origin} IN ('manual', 'csv', 'open_finance')`,
    ),
    check(
      "positions_quantity_source_values",
      sql`${table.quantitySource} IS NULL OR ${table.quantitySource} IN ('manual', 'institution')`,
    ),
    check(
      "positions_average_price_source_values",
      sql`${table.averagePriceSource} IS NULL OR ${table.averagePriceSource} IN ('manual', 'institution')`,
    ),
  ],
);

// Fechamento do mês (RN-24, SPEC-47). Registro imutável: o repositório só pode
// reabrir (`reopened_at`), e um gatilho no banco recusa qualquer outra
// alteração. Há no máximo um fechamento ativo por usuário e competência; o
// reaberto fica no histórico e não impede uma nova conclusão. Dinheiro em
// centavos (ADR 0007); competência `AAAA-MM`.
export const monthCloses = pgTable(
  "month_closes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    competence: text("competence").notNull(),
    methodologyVersion: text("methodology_version").notNull(),
    signalState: text("signal_state").notNull(),
    signalLastChange: date("signal_last_change", { mode: "string" }),
    signalChangePp: numeric("signal_change_pp", { precision: 6, scale: 2 }),
    planType: text("plan_type").notNull(),
    outsideCalendar: boolean("outside_calendar").notNull(),
    contributionCents: bigint("contribution_cents", {
      mode: "number",
    }).notNull(),
    valueBeforeCents: bigint("value_before_cents", {
      mode: "number",
    }).notNull(),
    positions: jsonb("positions").notNull(),
    computedOrders: jsonb("computed_orders").notNull(),
    executableOrders: jsonb("executable_orders").notNull(),
    minOrderCents: bigint("min_order_cents", { mode: "number" }).notNull(),
    roundLotCents: bigint("round_lot_cents", { mode: "number" }).notNull(),
    concludedAt: timestamp("concluded_at", { withTimezone: true }).notNull(),
    reopenedAt: timestamp("reopened_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("month_closes_active_idx")
      .on(table.userId, table.competence)
      .where(sql`${table.reopenedAt} IS NULL`),
    index("month_closes_user_id_idx").on(table.userId),
    check(
      "month_closes_competence_format",
      sql`${table.competence} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`,
    ),
    check(
      "month_closes_signal_state",
      sql`${table.signalState} IN ('inside', 'outside')`,
    ),
    check(
      "month_closes_plan_type",
      sql`${table.planType} IN ('contribution', 'rebalance')`,
    ),
    check(
      "month_closes_contribution_non_negative",
      sql`${table.contributionCents} >= 0`,
    ),
    check(
      "month_closes_value_non_negative",
      sql`${table.valueBeforeCents} >= 0`,
    ),
  ],
);

// Lições lidas (SPEC-78): a linha existe enquanto a lição está marcada como
// lida. Sem `CHECK` nem FK no slug, porque as lições moram em arquivos
// (`content/aprender/`).
export const lessonReads = pgTable(
  "lesson_reads",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    lessonSlug: text("lesson_slug").notNull(),
    readAt: timestamp("read_at", { withTimezone: true }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.lessonSlug] })],
);

// Conexão Open Finance (Pluggy): uma instituição conectada por usuário.
// `environment` é derivado de `connector.isSandbox` no ato da conexão e
// validado contra `PLUGGY_ENVIRONMENT`. `imported` indica a existência do
// último conjunto válido de investimentos e nunca volta a `false`.
export const connections = pgTable(
  "connections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    itemId: text("item_id").notNull(),
    environment: text("environment").notNull(),
    connectorId: text("connector_id"),
    connectorName: text("connector_name"),
    status: text("status").notNull(),
    executionStatus: text("execution_status"),
    imported: boolean("imported").notNull().default(false),
    // Resultado da última tentativa de aquisição, persistido para sobreviver
    // ao reload e distinguir o último conjunto válido da tentativa atual.
    lastAcquired: boolean("last_acquired").notNull().default(false),
    lastRejected: integer("last_rejected").notNull().default(0),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    consentExpiresAt: timestamp("consent_expires_at", { withTimezone: true }),
    // Estado por recurso (SPEC-113): `<recurso>_status` é o resultado da última
    // tentativa de coleta daquele recurso (nulo = ainda não tentado) e
    // `<recurso>_synced_at`, a data da origem do último conjunto válido. Uma
    // falha num recurso não derruba os investimentos nem os outros recursos.
    accountsStatus: text("accounts_status"),
    accountsSyncedAt: timestamp("accounts_synced_at", { withTimezone: true }),
    /** Estado da coleta dos cartões (SPEC-115), como `accounts_status`. */
    creditCardsStatus: text("credit_cards_status"),
    creditCardsSyncedAt: timestamp("credit_cards_synced_at", {
      withTimezone: true,
    }),
    /** Estado da coleta dos empréstimos (SPEC-116), como `accounts_status`. */
    loansStatus: text("loans_status"),
    loansSyncedAt: timestamp("loans_synced_at", { withTimezone: true }),
    /** Estado da coleta das transações (SPEC-117), como `accounts_status`. */
    transactionsStatus: text("transactions_status"),
    transactionsSyncedAt: timestamp("transactions_synced_at", {
      withTimezone: true,
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("connections_item_id_idx").on(table.itemId),
    index("connections_user_id_idx").on(table.userId),
    check(
      "connections_accounts_status_values",
      sql`${table.accountsStatus} IN ('ok', 'not_authorized', 'failed')`,
    ),
    check(
      "connections_credit_cards_status_values",
      sql`${table.creditCardsStatus} IN ('ok', 'not_authorized', 'failed')`,
    ),
    check(
      "connections_loans_status_values",
      sql`${table.loansStatus} IN ('ok', 'not_authorized', 'failed')`,
    ),
    check(
      "connections_transactions_status_values",
      sql`${table.transactionsStatus} IN ('ok', 'not_authorized', 'failed')`,
    ),
  ],
);

// Itens de investimento sincronizados do agregador, sem `raw_data` (minimização).
// Dinheiro em centavos (ADR 0007); moeda não-BRL fica com os valores nulos e
// `currency_code` preenchido. O índice único por (connection, source) garante o
// upsert idempotente.
export const investments = pgTable(
  "investments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    connectionId: uuid("connection_id")
      .notNull()
      .references(() => connections.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    sourceInvestmentId: text("source_investment_id").notNull(),
    code: text("code"),
    isin: text("isin"),
    name: text("name").notNull(),
    type: text("type"),
    subtype: text("subtype"),
    quantity: numeric("quantity"),
    balanceCents: bigint("balance_cents", { mode: "number" }),
    amountOriginalCents: bigint("amount_original_cents", { mode: "number" }),
    currencyCode: text("currency_code"),
    mappingStatus: text("mapping_status").notNull().default("pending"),
    mappingSource: text("mapping_source").notNull().default("automatic"),
    assetClass: text("asset_class"),
    suggestedAssetClass: text("suggested_asset_class"),
    positionId: uuid("position_id").references(() => positions.id, {
      onDelete: "set null",
    }),
    observedAt: timestamp("observed_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("investments_source_idx").on(
      table.connectionId,
      table.sourceInvestmentId,
    ),
    index("investments_user_id_idx").on(table.userId),
    check(
      "investments_mapping_status_values",
      sql`${table.mappingStatus} IN ('mapped', 'suggested', 'pending', 'outside_strategy')`,
    ),
    check(
      "investments_mapping_source_values",
      sql`${table.mappingSource} IN ('automatic', 'manual')`,
    ),
    check(
      "investments_mapped_has_class",
      sql`${table.mappingStatus} <> 'mapped' OR ${table.assetClass} IS NOT NULL`,
    ),
  ],
);

// Contas do Open Finance (SPEC-113): de depósito (`deposit`) e de cartão
// (`credit_card`). Sem número de conta, agência nem titular (minimização): `name`
// é o nome do produto. Dinheiro em centavos com sinal (ADR 0007); moeda não-BRL
// fica com os valores nulos e `currency_code` preenchido. `observed_at` é a data
// da origem, igual para todo o conjunto da conexão.
export const accounts = pgTable(
  "accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    connectionId: uuid("connection_id")
      .notNull()
      .references(() => connections.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    sourceAccountId: text("source_account_id").notNull(),
    kind: text("kind").notNull(),
    subtype: text("subtype"),
    name: text("name").notNull(),
    balanceCents: bigint("balance_cents", { mode: "number" }),
    availableBalanceCents: bigint("available_balance_cents", {
      mode: "number",
    }),
    creditLimitCents: bigint("credit_limit_cents", { mode: "number" }),
    balanceDueDate: date("balance_due_date", { mode: "string" }),
    // Fatura relevante do cartão (SPEC-115, `GET /bills`): a fechada de
    // vencimento mais próximo, ou a mais recente. `bill_total_cents` com sinal;
    // `bill_paid_cents` soma os pagamentos feitos a partir do fechamento.
    billTotalCents: bigint("bill_total_cents", { mode: "number" }),
    billPaidCents: bigint("bill_paid_cents", { mode: "number" }),
    billDueDate: date("bill_due_date", { mode: "string" }),
    billClosingDate: date("bill_closing_date", { mode: "string" }),
    currencyCode: text("currency_code"),
    observedAt: timestamp("observed_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("accounts_source_idx").on(
      table.connectionId,
      table.sourceAccountId,
    ),
    index("accounts_user_id_idx").on(table.userId),
    check(
      "accounts_kind_values",
      sql`${table.kind} IN ('deposit', 'credit_card')`,
    ),
    check(
      "accounts_card_fields_only_on_cards",
      sql`${table.kind} = 'credit_card' OR (${table.creditLimitCents} IS NULL AND ${table.balanceDueDate} IS NULL)`,
    ),
    check(
      "accounts_bill_only_on_cards",
      sql`${table.kind} = 'credit_card' OR (${table.billTotalCents} IS NULL AND ${table.billPaidCents} IS NULL AND ${table.billDueDate} IS NULL AND ${table.billClosingDate} IS NULL)`,
    ),
    check(
      "accounts_bill_needs_due_date",
      sql`${table.billDueDate} IS NOT NULL OR (${table.billTotalCents} IS NULL AND ${table.billPaidCents} IS NULL AND ${table.billClosingDate} IS NULL)`,
    ),
  ],
);

// Empréstimos do Open Finance (SPEC-116). Só os campos que as regras usam:
// nome do produto (nunca número de contrato), saldo devedor, parcela, taxa anual
// (fração), próximo vencimento, vencimento final e data observada. Dinheiro em
// centavos (ADR 0007); moeda não-BRL fica com os valores nulos e `currency_code`
// preenchido. `observed_at` é a data da origem, igual para o conjunto da conexão.
export const loans = pgTable(
  "loans",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    connectionId: uuid("connection_id")
      .notNull()
      .references(() => connections.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    sourceLoanId: text("source_loan_id").notNull(),
    productName: text("product_name").notNull(),
    outstandingBalanceCents: bigint("outstanding_balance_cents", {
      mode: "number",
    }),
    installmentCents: bigint("installment_cents", { mode: "number" }),
    interestRate: numeric("interest_rate", { mode: "number" }),
    nextDueDate: date("next_due_date", { mode: "string" }),
    maturityDate: date("maturity_date", { mode: "string" }),
    currencyCode: text("currency_code"),
    observedAt: timestamp("observed_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("loans_source_idx").on(table.connectionId, table.sourceLoanId),
    index("loans_user_id_idx").on(table.userId),
    check(
      "loans_non_negative_values",
      sql`(${table.outstandingBalanceCents} IS NULL OR ${table.outstandingBalanceCents} >= 0) AND (${table.installmentCents} IS NULL OR ${table.installmentCents} >= 0) AND (${table.interestRate} IS NULL OR ${table.interestRate} >= 0)`,
    ),
  ],
);

// Fluxo de caixa do mês (SPEC-117, RN-29): só os totais de entradas e saídas
// por conta de depósito e competência, calculados na memória a cada
// sincronização (ADR 0011). Nenhuma transação, descrição, contraparte ou valor
// individual é gravado. `observed_at` é a data da origem do conjunto. A
// conexão vem pela junção com `accounts`; apagar a conta apaga os totais.
export const cashFlowTotals = pgTable(
  "cash_flow_totals",
  {
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    competence: text("competence").notNull(),
    inflowCents: bigint("inflow_cents", { mode: "number" }).notNull(),
    outflowCents: bigint("outflow_cents", { mode: "number" }).notNull(),
    // Transações lançadas da competência e quantas vieram sem `categoryId`
    // (enriquecimento de categoria ausente): só contagens, nunca transações.
    postedCount: integer("posted_count").notNull().default(0),
    uncategorizedCount: integer("uncategorized_count").notNull().default(0),
    observedAt: timestamp("observed_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.accountId, table.competence] }),
    index("cash_flow_totals_user_id_idx").on(table.userId),
    check(
      "cash_flow_totals_competence_format",
      sql`${table.competence} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`,
    ),
    check(
      "cash_flow_totals_non_negative",
      sql`${table.inflowCents} >= 0 AND ${table.outflowCents} >= 0`,
    ),
    check(
      "cash_flow_totals_counts",
      sql`${table.uncategorizedCount} >= 0 AND ${table.uncategorizedCount} <= ${table.postedCount}`,
    ),
  ],
);

// Eventos de webhook do Open Finance (SPEC-85): deduplicação persistente por
// `event_id` com *fencing* por `claim_token` e recuperação de *claims* expirados.
export const openFinanceWebhookEvents = pgTable(
  "open_finance_webhook_events",
  {
    eventId: uuid("event_id").primaryKey(),
    event: text("event").notNull(),
    itemId: uuid("item_id").notNull(),
    status: text("status").notNull(),
    claimToken: uuid("claim_token").notNull(),
    claimedAt: timestamp("claimed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    receivedAt: timestamp("received_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    // Quantas vezes o evento foi reivindicado para processamento (SPEC-119).
    attempts: integer("attempts").notNull().default(1),
    // Código curto da última falha (lista fechada); nunca a mensagem da exceção.
    lastError: text("last_error"),
  },
  (table) => [
    check(
      "open_finance_webhook_events_status_values",
      sql`${table.status} IN ('processing', 'processed', 'failed')`,
    ),
    check(
      "open_finance_webhook_events_attempts_positive",
      sql`${table.attempts} >= 1`,
    ),
    check(
      "open_finance_webhook_events_last_error_values",
      sql`${table.lastError} IN ('rate-limited', 'provider-error', 'item-not-found', 'item-rejected', 'sync-failed')`,
    ),
    // Todo evento `failed` tem motivo, e nenhum outro estado tem.
    check(
      "open_finance_webhook_events_failed_has_error",
      sql`(${table.status} = 'failed') = (${table.lastError} IS NOT NULL)`,
    ),
    index("open_finance_webhook_events_received_at_idx").on(table.receivedAt),
  ],
);

// Registro dos avisos enviados pelo Telegram (SPEC-94): uma linha por evento, gravada só
// depois do envio confirmado. O índice único em (kind, key) impede mensagem repetida.
export const notificationLog = pgTable(
  "notification_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: text("kind").notNull(),
    key: text("key").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex("notification_log_kind_key_idx").on(table.kind, table.key),
    check(
      "notification_log_kind_values",
      sql`${table.kind} IN ('plan-available', 'selic-change')`,
    ),
  ],
);
