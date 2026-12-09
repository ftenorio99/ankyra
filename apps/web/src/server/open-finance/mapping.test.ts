import { groupByClass, type Position } from "@ankyra/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { getDb } from "../../db/client";
import { investments, positions } from "../../db/schema";
import type { PluggyClient, PluggyResource } from "./client";
import type { PluggyConfig } from "./config";
import { syncConnection } from "./connection";
import {
  countInvestmentReviewSummary,
  listInvestmentsForReview,
  updateInvestmentMapping,
} from "./repository";

const db = getDb();
const USER = "mapping-test-user";
const OTHER_USER = "mapping-other-user";
const CONFIG: PluggyConfig = {
  environment: "sandbox",
  apiBaseUrl: "https://api.pluggy.ai",
  clientId: "c",
  clientSecret: "s",
};

function makeClient(
  results: PluggyResource[],
  lastUpdatedAt?: string,
): PluggyClient {
  return {
    getItem: async () => ({
      id: "item-map-1",
      clientUserId: USER,
      status: "UPDATED",
      executionStatus: "SUCCESS",
      ...(lastUpdatedAt ? { lastUpdatedAt } : {}),
      connector: { id: 601, name: "Itaú", isSandbox: true },
    }),
    listInvestments: async () => ({
      results,
      total: results.length,
      totalPages: 1,
    }),
  } as unknown as PluggyClient;
}

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE "user" CASCADE`);
  await db.execute(
    sql`INSERT INTO "user" (id, name, email) VALUES (${USER}, 'Teste', 'map@example.test')`,
  );
});

afterEach(async () => {
  await db.execute(sql`TRUNCATE TABLE "user" CASCADE`);
});

describe("revisão de mapeamento no repositório (SPEC-84)", () => {
  it("confirma sugestão para mapped, cria position e entra em atual (CA2)", async () => {
    await syncConnection({
      userId: USER,
      itemId: "item-map-1",
      config: CONFIG,
      db,
      client: makeClient([
        {
          id: "inv-cdb",
          code: "CDB-1",
          name: "CDB Banco Inter 100% CDI",
          type: "FIXED_INCOME",
          subtype: "CDB",
          balance: 2500,
          amountOriginal: 2500,
          currencyCode: "BRL",
        },
      ]),
    });

    const before = await listInvestmentsForReview(db, USER);
    expect(before).toHaveLength(1);
    expect(before[0]?.mappingStatus).toBe("suggested");
    expect(await countInvestmentReviewSummary(db, USER)).toEqual({
      totalCount: 1,
      pendingCount: 1,
    });

    const updated = await updateInvestmentMapping(db, {
      userId: USER,
      investmentId: before[0]!.id,
      mappingStatus: "mapped",
      assetClass: "CDI",
    });
    expect(updated?.mappingStatus).toBe("mapped");
    expect(updated?.mappingSource).toBe("manual");
    expect(updated?.assetClass).toBe("CDI");
    expect(updated?.suggestedAssetClass).toBeNull();
    expect(await countInvestmentReviewSummary(db, USER)).toEqual({
      totalCount: 1,
      pendingCount: 0,
    });

    const posRows = await db
      .select()
      .from(positions)
      .where(eq(positions.userId, USER));
    expect(posRows).toHaveLength(1);
    expect(posRows[0]?.origin).toBe("open_finance");
    expect(posRows[0]?.mapping).toBe("manual");
    expect(posRows[0]?.assetClass).toBe("CDI");
    expect(posRows[0]?.valueCents).toBe(250_000);

    const grouped = groupByClass(
      posRows.map((r): Position => ({
        code: r.code,
        assetClass: r.assetClass as Position["assetClass"],
        mapping: r.mapping as Position["mapping"],
        valueCents: r.valueCents,
        updatedAt: "2026-12-09",
      })),
    );
    expect(grouped.byClass.CDI).toBe(250_000);

    // Duplo envio idempotente mantém uma única linha em positions (CA11).
    await updateInvestmentMapping(db, {
      userId: USER,
      investmentId: before[0]!.id,
      mappingStatus: "mapped",
      assetClass: "CDI",
    });
    expect(
      await db.select().from(positions).where(eq(positions.userId, USER)),
    ).toHaveLength(1);
  });

  it("marca fora da estratégia, tira de atual e preserva em nova sincronização (CA3)", async () => {
    await syncConnection({
      userId: USER,
      itemId: "item-map-1",
      config: CONFIG,
      db,
      client: makeClient([
        {
          id: "inv-bova",
          code: "BOVA11",
          name: "BOVA11",
          type: "ETF",
          balance: 1000,
          amountOriginal: 1000,
          currencyCode: "BRL",
        },
      ]),
    });

    const [item] = await listInvestmentsForReview(db, USER);
    const updated = await updateInvestmentMapping(db, {
      userId: USER,
      investmentId: item!.id,
      mappingStatus: "outside_strategy",
      assetClass: null,
    });
    expect(updated?.mappingStatus).toBe("outside_strategy");
    expect(updated?.mappingSource).toBe("manual");
    expect(updated?.assetClass).toBeNull();

    // Nova coleta completa com saldo atualizado preserva outside_strategy.
    await syncConnection({
      userId: USER,
      itemId: "item-map-1",
      config: CONFIG,
      db,
      client: makeClient(
        [
          {
            id: "inv-bova",
            code: "BOVA11",
            name: "BOVA11",
            type: "ETF",
            balance: 1200,
            amountOriginal: 1200,
            currencyCode: "BRL",
          },
        ],
        "2026-12-09T12:00:00.000Z",
      ),
    });

    const [after] = await listInvestmentsForReview(db, USER);
    expect(after?.mappingStatus).toBe("outside_strategy");
    expect(after?.mappingSource).toBe("manual");

    const posRows = await db
      .select()
      .from(positions)
      .where(eq(positions.userId, USER));
    expect(posRows).toHaveLength(1);
    expect(posRows[0]?.assetClass).toBeNull();
    expect(posRows[0]?.valueCents).toBe(120_000);
  });

  it("moeda estrangeira atualiza apenas investments sem criar position (CA4)", async () => {
    await syncConnection({
      userId: USER,
      itemId: "item-map-1",
      config: CONFIG,
      db,
      client: makeClient([
        {
          id: "inv-usd",
          code: "VT",
          name: "Vanguard Total World",
          type: "EQUITY",
          subtype: "ETF",
          balance: 500,
          amountOriginal: 500,
          currencyCode: "USD",
        },
      ]),
    });

    const [item] = await listInvestmentsForReview(db, USER);
    const updated = await updateInvestmentMapping(db, {
      userId: USER,
      investmentId: item!.id,
      mappingStatus: "mapped",
      assetClass: "GLOBAL",
    });
    expect(updated?.mappingStatus).toBe("mapped");
    expect(updated?.assetClass).toBe("GLOBAL");

    const [inv] = await db
      .select()
      .from(investments)
      .where(eq(investments.id, item!.id));
    expect(inv?.positionId).toBeNull();
    expect(
      await db.select().from(positions).where(eq(positions.userId, USER)),
    ).toHaveLength(0);

    // Outro usuário não pode alterar.
    expect(
      await updateInvestmentMapping(db, {
        userId: OTHER_USER,
        investmentId: item!.id,
        mappingStatus: "outside_strategy",
        assetClass: null,
      }),
    ).toBeNull();
  });

  it("serializa PATCH simultâneos no mesmo investimento sem duplicar positions", async () => {
    await syncConnection({
      userId: USER,
      itemId: "item-map-1",
      config: CONFIG,
      db,
      client: makeClient([
        {
          id: "inv-conc",
          code: "COE-1",
          name: "COE Autocall",
          type: "COE",
          subtype: null,
          balance: 1000,
          amountOriginal: 1000,
          currencyCode: "BRL",
        },
      ]),
    });
    const [item] = await listInvestmentsForReview(db, USER);

    const [r1, r2] = await Promise.all([
      updateInvestmentMapping(db, {
        userId: USER,
        investmentId: item!.id,
        mappingStatus: "mapped",
        assetClass: "CDI",
      }),
      updateInvestmentMapping(db, {
        userId: USER,
        investmentId: item!.id,
        mappingStatus: "mapped",
        assetClass: "IBOV",
      }),
    ]);

    expect(r1).not.toBeNull();
    expect(r2).not.toBeNull();
    const posRows = await db
      .select()
      .from(positions)
      .where(eq(positions.userId, USER));
    expect(posRows).toHaveLength(1);
    const [finalInv] = await listInvestmentsForReview(db, USER);
    expect(posRows[0]?.assetClass).toBe(finalInv?.assetClass);
  });

  it("serializa revisão manual concorrente com syncConnection sem perder mapeamento nem duplicar position", async () => {
    await syncConnection({
      userId: USER,
      itemId: "item-map-1",
      config: CONFIG,
      db,
      client: makeClient([
        {
          id: "inv-race",
          code: "CDB-1",
          name: "CDB Inter",
          type: "FIXED_INCOME",
          subtype: "CDB",
          balance: 1000,
          amountOriginal: 1000,
          currencyCode: "BRL",
        },
      ]),
    });
    const [item] = await listInvestmentsForReview(db, USER);

    await Promise.all([
      updateInvestmentMapping(db, {
        userId: USER,
        investmentId: item!.id,
        mappingStatus: "mapped",
        assetClass: "CDI",
      }),
      syncConnection({
        userId: USER,
        itemId: "item-map-1",
        config: CONFIG,
        db,
        client: makeClient(
          [
            {
              id: "inv-race",
              code: "CDB-1",
              name: "CDB Inter",
              type: "FIXED_INCOME",
              subtype: "CDB",
              balance: 1500,
              amountOriginal: 1500,
              currencyCode: "BRL",
            },
          ],
          "2026-12-09T12:00:00.000Z",
        ),
      }),
    ]);

    // Garante que após uma nova sincronização o mapeamento manual segue preservado.
    await syncConnection({
      userId: USER,
      itemId: "item-map-1",
      config: CONFIG,
      db,
      client: makeClient(
        [
          {
            id: "inv-race",
            code: "CDB-1",
            name: "CDB Inter",
            type: "FIXED_INCOME",
            subtype: "CDB",
            balance: 1500,
            amountOriginal: 1500,
            currencyCode: "BRL",
          },
        ],
        "2026-12-09T13:00:00.000Z",
      ),
    });

    const [finalInv] = await listInvestmentsForReview(db, USER);
    expect(finalInv?.mappingStatus).toBe("mapped");
    expect(finalInv?.mappingSource).toBe("manual");
    expect(finalInv?.assetClass).toBe("CDI");
    const posRows = await db
      .select()
      .from(positions)
      .where(eq(positions.userId, USER));
    expect(posRows).toHaveLength(1);
    expect(posRows[0]?.valueCents).toBe(150_000);
    expect(posRows[0]?.assetClass).toBe("CDI");
  });

  it("ordena listInvestmentsForReview por grupo (pendentes/sugeridos antes de classificados) e nome", async () => {
    await syncConnection({
      userId: USER,
      itemId: "item-map-1",
      config: CONFIG,
      db,
      client: makeClient([
        {
          id: "inv-zeta",
          code: "BOVA11",
          name: "Zeta BOVA11",
          type: "ETF",
          balance: 1000,
          amountOriginal: 1000,
          currencyCode: "BRL",
        },
        {
          id: "inv-fora",
          code: "B5P211",
          name: "Ação Fora",
          type: "ETF",
          balance: 1000,
          amountOriginal: 1000,
          currencyCode: "BRL",
        },
        {
          id: "inv-beta",
          code: "CDB-2",
          name: "Beta CDB",
          type: "FIXED_INCOME",
          subtype: "CDB",
          balance: 1000,
          amountOriginal: 1000,
          currencyCode: "BRL",
        },
        {
          id: "inv-alpha",
          code: "COE-2",
          name: "Alpha COE",
          type: "COE",
          balance: 1000,
          amountOriginal: 1000,
          currencyCode: "BRL",
        },
      ]),
    });

    const initial = await listInvestmentsForReview(db, USER);
    const fora = initial.find((r) => r.name === "Ação Fora")!;
    await updateInvestmentMapping(db, {
      userId: USER,
      investmentId: fora.id,
      mappingStatus: "outside_strategy",
      assetClass: null,
    });

    const ordered = await listInvestmentsForReview(db, USER);
    expect(ordered.map((r) => r.name)).toEqual([
      "Alpha COE",
      "Beta CDB",
      "Ação Fora",
      "Zeta BOVA11",
    ]);
  });
});
