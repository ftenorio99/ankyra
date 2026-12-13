import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(
  resolve(__dirname, "../../../apps/web/package.json"),
);

async function withClient<T>(
  run: (client: import("pg").Client) => Promise<T>,
): Promise<T> {
  const url = process.env.DATABASE_URL;
  if (!url || !new URL(url).pathname.endsWith("/ankyra_e2e")) {
    throw new Error("O helper Open Finance só roda contra o banco ankyra_e2e.");
  }
  const { Client } = require("pg") as typeof import("pg");
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
}

export type SeedInvestment = {
  id?: string;
  sourceInvestmentId: string;
  code: string | null;
  name: string;
  type: string | null;
  subtype: string | null;
  balanceCents: number | null;
  amountOriginalCents?: number | null;
  currencyCode?: string | null;
  mappingStatus: "mapped" | "suggested" | "pending" | "outside_strategy";
  mappingSource?: "automatic" | "manual";
  assetClass?: string | null;
  suggestedAssetClass?: string | null;
};

/** Semeia conexão e investimentos para o usuário de e2e (ou outro usuário). */
export async function seedOpenFinanceInvestments(
  email: string,
  items: SeedInvestment[],
  itemId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
): Promise<string[]> {
  return withClient(async (client) => {
    const userRes = await client.query<{ id: string }>(
      `SELECT id FROM "user" WHERE email = $1`,
      [email],
    );
    let userId = userRes.rows[0]?.id;
    if (!userId) {
      userId = `e2e-${email}`;
      await client.query(
        `INSERT INTO "user" (id, name, email) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING`,
        [userId, "Outro", email],
      );
    }

    const connRes = await client.query<{ id: string }>(
      `INSERT INTO connections (user_id, item_id, environment, connector_id, connector_name, status, execution_status, imported, last_acquired, last_rejected)
       VALUES ($1, $2, 'sandbox', '601', 'Itaú', 'UPDATED', 'SUCCESS', true, true, 0)
       ON CONFLICT (item_id) DO UPDATE SET updated_at = now()
       RETURNING id`,
      [userId, itemId],
    );
    const connectionId = connRes.rows[0]!.id;

    const ids: string[] = [];
    for (const item of items) {
      const res = await client.query<{ id: string }>(
        `INSERT INTO investments (
           connection_id, user_id, source_investment_id, code, name, type, subtype,
           balance_cents, amount_original_cents, currency_code,
           mapping_status, mapping_source, asset_class, suggested_asset_class, observed_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, now())
         ON CONFLICT (connection_id, source_investment_id) DO UPDATE SET
           mapping_status = excluded.mapping_status,
           mapping_source = excluded.mapping_source,
           asset_class = excluded.asset_class,
           suggested_asset_class = excluded.suggested_asset_class,
           balance_cents = excluded.balance_cents
         RETURNING id`,
        [
          connectionId,
          userId,
          item.sourceInvestmentId,
          item.code,
          item.name,
          item.type,
          item.subtype,
          item.balanceCents,
          item.amountOriginalCents ?? item.balanceCents,
          item.currencyCode ?? "BRL",
          item.mappingStatus,
          item.mappingSource ?? "automatic",
          item.assetClass ?? null,
          item.suggestedAssetClass ?? null,
        ],
      );
      ids.push(res.rows[0]!.id);
    }
    return ids;
  });
}

/** Remove conexões, investimentos e posições Open Finance semeados no e2e. */
export async function clearOpenFinanceInvestments(
  email: string,
): Promise<void> {
  await withClient(async (client) => {
    await client.query(
      `DELETE FROM positions WHERE origin = 'open_finance' AND user_id IN (SELECT id FROM "user" WHERE email = $1)`,
      [email],
    );
    await client.query(
      `DELETE FROM connections WHERE user_id IN (SELECT id FROM "user" WHERE email = $1)`,
      [email],
    );
  });
}

/** Atualiza `last_synced_at` das conexões do usuário no banco de e2e. */
export async function setConnectionLastSyncedAt(
  email: string,
  lastSyncedAt: Date | null,
): Promise<void> {
  await withClient(async (client) => {
    await client.query(
      `UPDATE connections SET last_synced_at = $1 WHERE user_id IN (SELECT id FROM "user" WHERE email = $2)`,
      [lastSyncedAt, email],
    );
  });
}

/** Conta posições Open Finance do usuário no banco de e2e. */
export async function countOpenFinancePositions(
  email: string,
): Promise<number> {
  return withClient(async (client) => {
    const res = await client.query<{ total: string }>(
      `SELECT count(*)::text AS total FROM positions WHERE origin = 'open_finance' AND user_id IN (SELECT id FROM "user" WHERE email = $1)`,
      [email],
    );
    return Number(res.rows[0]?.total ?? "0");
  });
}

/** Semeia uma posição Open Finance no banco de e2e (SPEC-86). */
export async function seedOpenFinancePosition(
  email: string,
  input: {
    code: string;
    description?: string;
    assetClass: string | null;
    mapping?: "automatic" | "manual" | "pending";
    valueCents: number;
    quantity: number | null;
    quantitySource: "manual" | "institution" | null;
    averagePriceCents: number | null;
    averagePriceSource: "manual" | "institution" | null;
  },
): Promise<string> {
  return withClient(async (client) => {
    const userRes = await client.query<{ id: string }>(
      `SELECT id FROM "user" WHERE email = $1`,
      [email],
    );
    let userId = userRes.rows[0]?.id;
    if (!userId) {
      userId = `e2e-${email}`;
      await client.query(
        `INSERT INTO "user" (id, name, email) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING`,
        [userId, "Outro", email],
      );
    }
    const res = await client.query<{ id: string }>(
      `INSERT INTO positions (
         user_id, code, description, asset_class, mapping, value_cents,
         quantity, quantity_source, average_price_cents, average_price_source, origin, updated_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'open_finance', now())
       RETURNING id`,
      [
        userId,
        input.code,
        input.description ?? "",
        input.assetClass,
        input.mapping ?? "automatic",
        input.valueCents,
        input.quantity === null ? null : String(input.quantity),
        input.quantitySource,
        input.averagePriceCents,
        input.averagePriceSource,
      ],
    );
    return res.rows[0]!.id;
  });
}

export type SeedAccount = {
  sourceAccountId: string;
  kind?: "deposit" | "credit_card";
  subtype?: string | null;
  name?: string;
  balanceCents: number | null;
  availableBalanceCents?: number | null;
  /** Só cartão (SPEC-115): a fatura de `GET /bills`, total e vencimento. */
  billTotalCents?: number | null;
  billDueDate?: string | null;
};

/**
 * Semeia uma conexão com contas (SPEC-113) para o usuário de e2e, com
 * `accounts_status = 'ok'` e a data da origem `observedAt` em todas as contas.
 */
export async function seedOpenFinanceAccounts(
  email: string,
  accounts: SeedAccount[],
  observedAt: Date,
  itemId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
): Promise<void> {
  await withClient(async (client) => {
    const userRes = await client.query<{ id: string }>(
      `SELECT id FROM "user" WHERE email = $1`,
      [email],
    );
    const userId = userRes.rows[0]?.id;
    if (!userId) throw new Error("usuário de e2e inexistente");
    const connRes = await client.query<{ id: string }>(
      `INSERT INTO connections (user_id, item_id, environment, connector_id, connector_name, status, execution_status, imported, last_acquired, last_rejected, last_synced_at, accounts_status, accounts_synced_at)
       VALUES ($1, $2, 'sandbox', '601', 'Banco de teste', 'UPDATED', 'SUCCESS', true, true, 0, $3, 'ok', $3)
       ON CONFLICT (item_id) DO UPDATE SET accounts_status = 'ok', accounts_synced_at = $3, last_synced_at = $3, updated_at = now()
       RETURNING id`,
      [userId, itemId, observedAt],
    );
    const connectionId = connRes.rows[0]!.id;
    await client.query(`DELETE FROM accounts WHERE connection_id = $1`, [
      connectionId,
    ]);
    for (const account of accounts) {
      await client.query(
        `INSERT INTO accounts (connection_id, user_id, source_account_id, kind, subtype, name, balance_cents, available_balance_cents, currency_code, observed_at, bill_total_cents, bill_paid_cents, bill_due_date)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'BRL', $9, $10, $11, $12)`,
        [
          connectionId,
          userId,
          account.sourceAccountId,
          account.kind ?? "deposit",
          account.subtype === undefined ? "CHECKING_ACCOUNT" : account.subtype,
          account.name ?? "Conta corrente",
          account.balanceCents,
          account.availableBalanceCents === undefined
            ? account.balanceCents
            : account.availableBalanceCents,
          observedAt,
          account.billTotalCents ?? null,
          account.billDueDate ? 0 : null,
          account.billDueDate ?? null,
        ],
      );
    }
  });
}

/** Muda `accounts_status` das conexões do usuário no banco de e2e. */
export async function setAccountsStatus(
  email: string,
  status: "ok" | "not_authorized" | "failed" | null,
): Promise<void> {
  await withClient(async (client) => {
    await client.query(
      `UPDATE connections SET accounts_status = $1 WHERE user_id IN (SELECT id FROM "user" WHERE email = $2)`,
      [status, email],
    );
  });
}

/** Muda `credit_cards_status` das conexões do usuário no banco de e2e (SPEC-115). */
export async function setCreditCardsStatus(
  email: string,
  status: "ok" | "not_authorized" | "failed" | null,
): Promise<void> {
  await withClient(async (client) => {
    await client.query(
      `UPDATE connections SET credit_cards_status = $1 WHERE user_id IN (SELECT id FROM "user" WHERE email = $2)`,
      [status, email],
    );
  });
}

/** Remove as conexões (e, em cascata, as contas) do usuário no banco de e2e. */
export async function clearOpenFinanceAccounts(email: string): Promise<void> {
  await withClient(async (client) => {
    await client.query(
      `DELETE FROM connections WHERE user_id IN (SELECT id FROM "user" WHERE email = $1)`,
      [email],
    );
  });
}

export type SeedLoan = {
  sourceLoanId: string;
  productName?: string;
  outstandingBalanceCents: number | null;
  installmentCents: number | null;
  nextDueDate: string | null;
  maturityDate?: string | null;
  interestRate?: number | null;
};

/**
 * Semeia empréstimos (SPEC-116) numa conexão do usuário de e2e, com
 * `loans_status = 'ok'` e a data da origem `observedAt`.
 */
export async function seedOpenFinanceLoans(
  email: string,
  loans: SeedLoan[],
  observedAt: Date,
  itemId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
): Promise<void> {
  await withClient(async (client) => {
    const userRes = await client.query<{ id: string }>(
      `SELECT id FROM "user" WHERE email = $1`,
      [email],
    );
    const userId = userRes.rows[0]?.id;
    if (!userId) throw new Error("usuário de e2e inexistente");
    const connRes = await client.query<{ id: string }>(
      `INSERT INTO connections (user_id, item_id, environment, connector_id, connector_name, status, execution_status, imported, last_acquired, last_rejected, last_synced_at, loans_status, loans_synced_at)
       VALUES ($1, $2, 'sandbox', '601', 'Banco de teste', 'UPDATED', 'SUCCESS', true, true, 0, $3, 'ok', $3)
       ON CONFLICT (item_id) DO UPDATE SET loans_status = 'ok', loans_synced_at = $3, updated_at = now()
       RETURNING id`,
      [userId, itemId, observedAt],
    );
    const connectionId = connRes.rows[0]!.id;
    await client.query(`DELETE FROM loans WHERE connection_id = $1`, [
      connectionId,
    ]);
    for (const loan of loans) {
      await client.query(
        `INSERT INTO loans (connection_id, user_id, source_loan_id, product_name, outstanding_balance_cents, installment_cents, interest_rate, next_due_date, maturity_date, currency_code, observed_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'BRL', $10)`,
        [
          connectionId,
          userId,
          loan.sourceLoanId,
          loan.productName ?? "Crédito pessoal",
          loan.outstandingBalanceCents,
          loan.installmentCents,
          loan.interestRate ?? null,
          loan.nextDueDate,
          loan.maturityDate ?? null,
          observedAt,
        ],
      );
    }
  });
}

/** Muda `loans_status` das conexões do usuário no banco de e2e (SPEC-116). */
export async function setLoansStatus(
  email: string,
  status: "ok" | "not_authorized" | "failed" | null,
): Promise<void> {
  await withClient(async (client) => {
    await client.query(
      `UPDATE connections SET loans_status = $1 WHERE user_id IN (SELECT id FROM "user" WHERE email = $2)`,
      [status, email],
    );
  });
}

export type SeedWebhookEvent = {
  eventId: string;
  itemId: string;
  event?: string;
  status: "processing" | "processed" | "failed";
  attempts?: number;
  lastError?: string | null;
  receivedAt?: Date;
};

/** Semeia eventos do webhook (SPEC-119) no banco de e2e. */
export async function seedWebhookEvents(
  events: SeedWebhookEvent[],
): Promise<void> {
  await withClient(async (client) => {
    for (const event of events) {
      const receivedAt = event.receivedAt ?? new Date();
      await client.query(
        `INSERT INTO open_finance_webhook_events (event_id, event, item_id, status, claim_token, claimed_at, received_at, processed_at, attempts, last_error)
         VALUES ($1, $2, $3, $4, gen_random_uuid(), $5, $5, $6, $7, $8)`,
        [
          event.eventId,
          event.event ?? "item/updated",
          event.itemId,
          event.status,
          receivedAt,
          event.status === "processed" ? receivedAt : null,
          event.attempts ?? 1,
          event.lastError ?? null,
        ],
      );
    }
  });
}

/** Remove todos os eventos do webhook do banco de e2e. */
export async function clearWebhookEvents(): Promise<void> {
  await withClient(async (client) => {
    await client.query(`DELETE FROM open_finance_webhook_events`);
  });
}
