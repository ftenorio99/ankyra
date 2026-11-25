import { ASSET_CLASSES } from "@ankyra/core";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb, getPool } from "../../db/client";
import type { MonthCloseValues } from "../contracts/month-close";
import {
  MonthCloseConflictError,
  createMonthCloseRepository,
} from "./month-close-repository";

const db = getDb();
const repository = createMonthCloseRepository(db);
const USER = "month-close-test-user";
const NOW = new Date("2026-11-23T15:00:00Z");
const LATER = new Date("2026-11-23T18:00:00Z");

const zeros = Object.fromEntries(ASSET_CLASSES.map((c) => [c, 0])) as Record<
  (typeof ASSET_CLASSES)[number],
  number
>;

function values(overrides: Partial<MonthCloseValues> = {}): MonthCloseValues {
  return {
    competence: "2026-11",
    methodologyVersion: "v1",
    signal: { state: "outside", lastChange: "2026-09-17", changePp: 0.25 },
    planType: "contribution",
    outsideCalendar: false,
    contributionCents: 500_000,
    valueBeforeCents: 47_200_000,
    positions: {
      items: [
        {
          code: "BOVA11",
          assetClass: "IBOV",
          mapping: "automatic",
          valueCents: 4_000_000,
        },
      ],
      byClass: { ...zeros, IBOV: 4_000_000 },
    },
    computedOrders: { ...zeros, CDI: 260_241 },
    executableOrders: { ...zeros, CDI: 269_000 },
    preferences: { minOrderCents: 10_000, roundLotCents: 1_000 },
    concludedAt: NOW,
    ...overrides,
  };
}

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE "user" CASCADE`);
  await db.execute(
    sql`INSERT INTO "user" (id, name, email) VALUES (${USER}, 'Teste', 'fechamento@example.test')`,
  );
});

afterAll(async () => {
  await db.execute(sql`TRUNCATE TABLE "user" CASCADE`);
  await getPool().end();
});

describe("fechamentos do mês no banco", () => {
  it("RN-24: grava e lê o fechamento com os campos do registro", async () => {
    const created = await repository.insert(USER, values());
    expect(created).toMatchObject({
      competence: "2026-11",
      methodologyVersion: "v1",
      signal: { state: "outside", lastChange: "2026-09-17", changePp: 0.25 },
      contributionCents: 500_000,
      valueBeforeCents: 47_200_000,
      executableOrders: { ...zeros, CDI: 269_000 },
      concludedAt: NOW.toISOString(),
      reopenedAt: null,
    });
    const found = await repository.findActive(USER, "2026-11");
    expect(found).toEqual(created);
    expect(found).toMatchObject({
      competence: "2026-11",
      planType: "contribution",
      outsideCalendar: false,
      positions: values().positions,
      computedOrders: values().computedOrders,
      executableOrders: values().executableOrders,
      preferences: values().preferences,
      valueBeforeCents: values().valueBeforeCents,
    });
  });

  it("CA4: duas gravações simultâneas da mesma competência deixam um só fechamento ativo", async () => {
    const results = await Promise.allSettled([
      repository.insert(USER, values()),
      repository.insert(USER, values({ contributionCents: 1_000_000 })),
    ]);
    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(
      MonthCloseConflictError,
    );
    expect(await repository.list(USER)).toHaveLength(1);
  });

  it("CA8 e RN-24: o banco recusa alterar qualquer coluna, exceto reopened_at de nulo para data", async () => {
    const created = await repository.insert(USER, values());

    await expect(
      db.execute(
        sql`UPDATE month_closes SET contribution_cents = 1 WHERE id = ${created.id}`,
      ),
    ).rejects.toThrow();
    await expect(
      db.execute(
        sql`UPDATE month_closes SET executable_orders = '{}'::jsonb WHERE id = ${created.id}`,
      ),
    ).rejects.toThrow();

    // A reabertura é a única alteração que passa.
    await db.execute(
      sql`UPDATE month_closes SET reopened_at = now() WHERE id = ${created.id}`,
    );

    // Depois de reaberto, nem a própria reabertura se repete.
    await expect(
      db.execute(
        sql`UPDATE month_closes SET reopened_at = now() WHERE id = ${created.id}`,
      ),
    ).rejects.toThrow();
  });

  it("CA8: o repositório não expõe função de alteração além de reopen", () => {
    expect(Object.keys(repository).sort()).toEqual([
      "findActive",
      "insert",
      "list",
      "listActiveValues",
      "reopen",
    ]);
  });

  it("CA9 e RN-24: reabrir grava reopenedAt, libera uma nova conclusão e mantém o histórico", async () => {
    const first = await repository.insert(USER, values());
    const reopened = await repository.reopen(USER, first.id, LATER);
    expect(reopened).toMatchObject({
      id: first.id,
      reopenedAt: LATER.toISOString(),
    });
    expect(await repository.findActive(USER, "2026-11")).toBeNull();

    const second = await repository.insert(
      USER,
      values({ concludedAt: LATER }),
    );
    expect(second.id).not.toBe(first.id);

    const list = await repository.list(USER);
    expect(list.map((close) => close.id)).toEqual([second.id, first.id]);
    expect(list[1]?.reopenedAt).toBe(LATER.toISOString());
  });

  it("CA9: reabrir sem ativo com esse id devolve null", async () => {
    expect(
      await repository.reopen(
        USER,
        "00000000-0000-4000-8000-000000000000",
        LATER,
      ),
    ).toBeNull();
  });

  it("CA10 e RN-17: listActiveValues devolve só os fechamentos ativos do usuário a partir de from", async () => {
    const OTHER = "month-close-other-user";
    // Anterior a `from`: fica de fora.
    await repository.insert(
      USER,
      values({
        competence: "2026-10",
        valueBeforeCents: 1,
        contributionCents: 2,
      }),
    );
    // Reaberto e reconcluído: só o novo entra.
    const reopened = await repository.insert(
      USER,
      values({
        competence: "2026-11",
        valueBeforeCents: 9_999,
        contributionCents: 9,
      }),
    );
    await repository.reopen(USER, reopened.id, LATER);
    await repository.insert(
      USER,
      values({
        competence: "2026-11",
        valueBeforeCents: 10_000_000,
        contributionCents: 500_000,
        concludedAt: LATER,
      }),
    );
    await repository.insert(
      USER,
      values({
        competence: "2026-12",
        valueBeforeCents: 10_605_000,
        contributionCents: 0,
      }),
    );

    expect(await repository.listActiveValues(USER, "2026-11")).toEqual([
      {
        competence: "2026-11",
        valueBeforeCents: 10_000_000,
        contributionCents: 500_000,
      },
      {
        competence: "2026-12",
        valueBeforeCents: 10_605_000,
        contributionCents: 0,
      },
    ]);
    // O índice `single_user` aceita um usuário por vez: o filtro de dono é
    // conferido consultando outro id enquanto os fechamentos de A existem.
    expect(await repository.listActiveValues(OTHER, "2026-11")).toEqual([]);
  });
});
