import {
  bigint,
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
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
export const preferences = pgTable("preferences", {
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
});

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
