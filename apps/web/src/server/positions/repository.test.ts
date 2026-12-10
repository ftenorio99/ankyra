import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb, getPool } from "../../db/client";
import {
  PositionNotFoundError,
  type ReplaceItem,
  createPositionsRepository,
} from "./repository";

const db = getDb();
const repository = createPositionsRepository(db);
const USER = "repo-test-user";
const NOW = new Date("2026-11-22T15:00:00Z");
const LATER = new Date("2026-11-23T10:00:00Z");

const bova: ReplaceItem = {
  code: "BOVA11",
  description: "",
  assetClass: "IBOV",
  mapping: "automatic",
  valueCents: 100_000,
  averagePriceCents: null,
  quantity: null,
};
const lci: ReplaceItem = {
  code: "LCI Banco X",
  description: "Vence em 2028",
  assetClass: "CDI",
  mapping: "automatic",
  valueCents: 300_000,
  averagePriceCents: 1_000,
  quantity: null,
};
const cdb: ReplaceItem = {
  code: "CDB Banco Y",
  description: "",
  assetClass: null,
  mapping: "pending",
  valueCents: 50_000,
  averagePriceCents: null,
  quantity: null,
};

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE "user" CASCADE`);
  await db.execute(
    sql`INSERT INTO "user" (id, name, email) VALUES (${USER}, 'Teste', 'repo@example.test')`,
  );
});

afterAll(async () => {
  await db.execute(sql`TRUNCATE TABLE "user" CASCADE`);
  await getPool().end();
});

describe("repositório de posições no banco", () => {
  it("CA6: insere, atualiza mantendo id e origin e apaga a ausente, numa chamada", async () => {
    const first = await repository.replace(USER, [bova, lci], NOW);
    expect(first.map((row) => row.code)).toEqual(["BOVA11", "LCI Banco X"]);
    const lciId = first.find((row) => row.code === "LCI Banco X")!.id;
    await db.execute(
      sql`UPDATE positions SET origin = 'csv' WHERE id = ${lciId}`,
    );

    const second = await repository.replace(
      USER,
      [{ ...lci, id: lciId, valueCents: 350_000 }, cdb],
      LATER,
    );
    expect(second).toHaveLength(2);
    const updated = second.find((row) => row.id === lciId);
    expect(updated).toMatchObject({
      code: "LCI Banco X",
      valueCents: 350_000,
      origin: "csv",
      averagePriceCents: 1_000,
      quantity: null,
      description: "Vence em 2028",
    });
    const inserted = second.find((row) => row.code === "CDB Banco Y");
    expect(inserted).toMatchObject({
      origin: "manual",
      assetClass: null,
      mapping: "pending",
    });
    for (const row of second) expect(row.updatedAt).toEqual(LATER);
    expect(second.some((row) => row.code === "BOVA11")).toBe(false);
    expect(await repository.list(USER)).toEqual(second);
  });

  it("CA7: id inexistente desfaz a transação inteira", async () => {
    const before = await repository.replace(USER, [bova, lci], NOW);
    await expect(
      repository.replace(
        USER,
        [cdb, { ...bova, id: "44444444-4444-4444-8444-444444444444" }],
        LATER,
      ),
    ).rejects.toEqual(new PositionNotFoundError(1));
    expect(await repository.list(USER)).toEqual(before);
  });

  it("CA7: violação de CHECK no meio do conjunto desfaz tudo", async () => {
    const before = await repository.replace(USER, [bova], NOW);
    await expect(
      repository.replace(USER, [cdb, { ...lci, valueCents: -1 }], LATER),
    ).rejects.toThrow();
    expect(await repository.list(USER)).toEqual(before);
  });

  it("lista ordenada por código sem diferenciar maiúsculas", async () => {
    await repository.replace(
      USER,
      [
        { ...bova, code: "wrld11", assetClass: "GLOBAL" },
        bova,
        { ...cdb, code: "Cdb Banco Y" },
      ],
      NOW,
    );
    expect((await repository.list(USER)).map((row) => row.code)).toEqual([
      "BOVA11",
      "Cdb Banco Y",
      "wrld11",
    ]);
  });

  it("update, find e remove só valem para a posição do usuário", async () => {
    const [row] = await repository.replace(USER, [bova], NOW);
    const updated = await repository.update(
      USER,
      row!.id,
      { averagePriceCents: 2_000, assetClass: "CDI", mapping: "manual" },
      LATER,
    );
    expect(updated).toMatchObject({
      averagePriceCents: 2_000,
      assetClass: "CDI",
      mapping: "manual",
      updatedAt: LATER,
    });
    expect(await repository.find("outro", row!.id)).toBeNull();
    expect(
      await repository.update("outro", row!.id, { valueCents: 1 }, LATER),
    ).toBeNull();
    expect(await repository.remove("outro", row!.id)).toBe(false);
    expect(await repository.remove(USER, row!.id)).toBe(true);
    expect(await repository.list(USER)).toEqual([]);
  });

  it("CA9: conjunto vazio apaga todas as posições do usuário", async () => {
    await repository.replace(USER, [bova, lci], NOW);
    expect(await repository.replace(USER, [], LATER)).toEqual([]);
  });

  it("CA12: a quantidade volta do numeric como número, ao inserir, atualizar e apagar", async () => {
    const [inserted] = await repository.replace(
      USER,
      [{ ...bova, quantity: 1_000_000_000_000 }],
      NOW,
    );
    expect(inserted?.quantity).toBe(1_000_000_000_000);
    const id = inserted!.id;

    const [replaced] = await repository.replace(
      USER,
      [{ ...bova, id, quantity: 100 }],
      LATER,
    );
    expect(replaced?.quantity).toBe(100);

    // Um PATCH sem quantidade não a apaga.
    expect(
      (await repository.update(USER, id, { valueCents: 1 }, LATER))?.quantity,
    ).toBe(100);
    expect(
      (await repository.update(USER, id, { quantity: 7 }, LATER))?.quantity,
    ).toBe(7);
    expect((await repository.find(USER, id))?.quantity).toBe(7);
    expect(
      (await repository.update(USER, id, { quantity: null }, LATER))?.quantity,
    ).toBeNull();
    expect((await repository.list(USER))[0]?.quantity).toBeNull();
  });

  it("SPEC-86 CA4/CA5: preserva origin=open_finance e quantitySource=institution ao complementar preço médio no PUT", async () => {
    const [inserted] = await repository.replace(
      USER,
      [{ ...bova, quantity: 10 }],
      NOW,
    );
    const id = inserted!.id;
    await db.execute(
      sql`UPDATE positions SET origin = 'open_finance', quantity_source = 'institution' WHERE id = ${id}`,
    );

    // PUT mantendo quantity = 10 e preenchendo averagePriceCents = 10_500.
    const [afterPut] = await repository.replace(
      USER,
      [{ ...bova, id, quantity: 10, averagePriceCents: 10_500 }],
      LATER,
    );
    expect(afterPut).toMatchObject({
      origin: "open_finance",
      quantity: 10,
      quantitySource: "institution",
      averagePriceCents: 10_500,
      averagePriceSource: "manual",
    });

    // PATCH alterando quantity grava quantitySource = "manual"; limpar grava null.
    const afterPatch = await repository.update(
      USER,
      id,
      { quantity: 12 },
      LATER,
    );
    expect(afterPatch?.quantitySource).toBe("manual");

    const afterClear = await repository.update(
      USER,
      id,
      { averagePriceCents: null },
      LATER,
    );
    expect(afterClear?.averagePriceSource).toBeNull();
  });
});
