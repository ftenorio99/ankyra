import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { SgsError, type SgsPoint } from "@ankyra/market-data";
import { getDb, getPool } from "../../db/client";
import {
  loadSelicTarget,
  readSelicSeries,
  upsertSelicTarget,
} from "./selic-target";

const db = getDb();

async function rows(): Promise<Array<{ date: string; value: string }>> {
  const result = await db.execute<{ date: string; value: string }>(
    sql`SELECT date::text AS date, value::text AS value FROM selic_target ORDER BY date`,
  );
  return result.rows;
}

function response(body: unknown, status = 200): Response {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: async () => body,
  } as unknown as Response;
}

const fixture = (name: string): unknown =>
  JSON.parse(
    readFileSync(
      fileURLToPath(
        new URL(
          `../../../../../packages/market-data/test/fixtures/${name}`,
          import.meta.url,
        ),
      ),
      "utf8",
    ),
  );

function dayAt(offset: number): string {
  return new Date(Date.UTC(2000, 0, 1) + offset * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

beforeEach(async () => {
  await db.execute(sql`DELETE FROM selic_target`);
});

afterAll(async () => {
  await getPool().end();
});

describe("upsertSelicTarget (CA12)", () => {
  it("grava, repete sem duplicar e atualiza só o valor revisado", async () => {
    const points: SgsPoint[] = [
      { date: "2020-01-02", value: "4.50" },
      { date: "2020-01-03", value: "4.25" },
    ];
    await upsertSelicTarget(db, points);
    expect(await rows()).toEqual(points);

    await upsertSelicTarget(db, points);
    expect(await rows()).toEqual(points);

    await upsertSelicTarget(db, [{ date: "2020-01-02", value: "5.00" }]);
    expect(await rows()).toEqual([
      { date: "2020-01-02", value: "5.00" },
      { date: "2020-01-03", value: "4.25" },
    ]);
  });
});

describe("upsertSelicTarget (CA13)", () => {
  it("devolve os valores como texto exato, sem ponto flutuante", async () => {
    await upsertSelicTarget(db, [
      { date: "2020-01-02", value: "14.25" },
      { date: "2020-01-03", value: "0.10" },
      { date: "2020-01-04", value: "9999.99" },
      { date: "2020-01-05", value: "10" },
    ]);
    expect(await rows()).toEqual([
      { date: "2020-01-02", value: "14.25" },
      { date: "2020-01-03", value: "0.10" },
      { date: "2020-01-04", value: "9999.99" },
      { date: "2020-01-05", value: "10.00" },
    ]);
  });
});

describe("upsertSelicTarget (CA14)", () => {
  it("grava 2.500 pontos inteiros e não falha com a lista vazia", async () => {
    const points: SgsPoint[] = Array.from({ length: 2_500 }, (_, index) => ({
      date: dayAt(index),
      value: "10.00",
    }));
    await upsertSelicTarget(db, points);
    const count = await db.execute<{ total: string }>(
      sql`SELECT count(*)::text AS total FROM selic_target`,
    );
    expect(count.rows[0]?.total).toBe("2500");

    await expect(upsertSelicTarget(db, [])).resolves.toBe(0);
    expect(
      (
        await db.execute<{ total: string }>(
          sql`SELECT count(*)::text AS total FROM selic_target`,
        )
      ).rows[0]?.total,
    ).toBe("2500");
  });
});

describe("loadSelicTarget (CA15)", () => {
  it("grava de 2010 até today e devolve pontos e a última data", async () => {
    const bodies = [
      response(fixture("sgs-432-2010-2019.json")),
      response(fixture("sgs-432-2020-2026.json")),
    ];
    let call = 0;
    const fetchImpl = (async () => {
      const next = bodies[call];
      call += 1;
      if (!next) throw new Error("chamada além das respostas gravadas");
      return next;
    }) as unknown as typeof fetch;

    const result = await loadSelicTarget({
      db,
      today: "2026-11-19",
      fetch: fetchImpl,
      sleep: async () => {},
      log: () => {},
    });
    expect(result).toMatchObject({ points: 5, lastDate: "2026-11-19" });
    expect(result.loaded.map((point) => point.date)).toEqual([
      "2010-01-01",
      "2010-01-02",
      "2019-12-31",
      "2020-01-01",
      "2026-11-19",
    ]);
    expect((await rows()).map((row) => row.date)).toEqual([
      "2010-01-01",
      "2010-01-02",
      "2019-12-31",
      "2020-01-01",
      "2026-11-19",
    ]);
  });

  it("não grava nada quando a segunda janela falha", async () => {
    await upsertSelicTarget(db, [{ date: "2009-12-31", value: "8.75" }]);
    const bodies = [
      response(fixture("sgs-432-2010-2019.json")),
      response({}, 503),
      response({}, 503),
      response({}, 503),
    ];
    let call = 0;
    const fetchImpl = (async () => {
      const next = bodies[call];
      call += 1;
      if (!next) throw new Error("chamada além das respostas gravadas");
      return next;
    }) as unknown as typeof fetch;

    const error = await loadSelicTarget({
      db,
      today: "2026-11-19",
      fetch: fetchImpl,
      sleep: async () => {},
      log: () => {},
    }).catch((thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(SgsError);
    expect(await rows()).toEqual([{ date: "2009-12-31", value: "8.75" }]);
  });
});

describe("readSelicSeries (#45)", () => {
  it("devolve os pontos em ordem crescente, com o valor como número", async () => {
    await upsertSelicTarget(db, [
      { date: "2020-01-03", value: "4.25" },
      { date: "2020-01-02", value: "4.50" },
    ]);
    expect(await readSelicSeries(db)).toEqual([
      { date: "2020-01-02", value: 4.5 },
      { date: "2020-01-03", value: 4.25 },
    ]);
  });

  it("devolve lista vazia sem pontos gravados", async () => {
    expect(await readSelicSeries(db)).toEqual([]);
  });
});
