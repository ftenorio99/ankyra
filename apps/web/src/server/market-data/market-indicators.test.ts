import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb, getPool } from "../../db/client";
import {
  indicatorCoversUntil,
  missingIndicatorCompetences,
  readLatestIndicators,
  upsertMarketIndicators,
} from "./market-indicators";

const db = getDb();

beforeEach(async () => {
  await db.execute(sql`DELETE FROM market_indicators`);
});

afterAll(async () => {
  await db.execute(sql`DELETE FROM market_indicators`);
  await getPool().end();
});

describe("readLatestIndicators (SPEC-58 CA8)", () => {
  it("devolve null para os dois indicadores sem linha", async () => {
    expect(await readLatestIndicators(db)).toEqual({
      usdBrl: null,
      ipca12m: null,
    });
  });

  it("devolve a maior competência de cada indicador, cada um com a sua", async () => {
    await db.execute(sql`
      INSERT INTO market_indicators (competence, indicator, value, source) VALUES
        ('2026-09', 'USD_BRL', 5.3800, 'ptax'),
        ('2026-10', 'USD_BRL', 5.4350, 'ptax'),
        ('2025-02', 'IPCA_12M', 5.0600, 'ipca'),
        ('2025-03', 'IPCA_12M', -0.2500, 'ipca')`);
    expect(await readLatestIndicators(db)).toEqual({
      usdBrl: { competence: "2026-10", value: "5.4350" },
      ipca12m: { competence: "2025-03", value: "-0.2500" },
    });
  });

  it("com só o IPCA gravado, o dólar é null", async () => {
    await db.execute(sql`
      INSERT INTO market_indicators (competence, indicator, value, source) VALUES
        ('2026-09', 'IPCA_12M', 4.5800, 'ipca')`);
    expect(await readLatestIndicators(db)).toEqual({
      usdBrl: null,
      ipca12m: { competence: "2026-09", value: "4.5800" },
    });
  });
});

describe("upsert, faltantes e cobertura dos indicadores", () => {
  it("o upsert grava o texto e sobrescreve a mesma competência", async () => {
    await upsertMarketIndicators(db, [
      {
        competence: "2026-10" as never,
        indicator: "USD_BRL",
        value: "5.4",
        source: "ptax",
      },
    ]);
    await upsertMarketIndicators(db, [
      {
        competence: "2026-10" as never,
        indicator: "USD_BRL",
        value: "5.4321",
        source: "ptax",
      },
    ]);
    expect((await readLatestIndicators(db)).usdBrl).toEqual({
      competence: "2026-10",
      value: "5.4321",
    });
  });

  it("faltantes e cobertura olham só o indicador pedido", async () => {
    await db.execute(sql`
      INSERT INTO market_indicators (competence, indicator, value, source) VALUES
        ('2026-09', 'USD_BRL', 5.38, 'ptax'),
        ('2026-10', 'IPCA_12M', 4.63, 'ipca')`);
    const window = ["2026-09", "2026-10"] as never[];
    expect(await missingIndicatorCompetences(db, window, "USD_BRL")).toEqual([
      "2026-10",
    ]);
    expect(await missingIndicatorCompetences(db, window, "IPCA_12M")).toEqual([
      "2026-09",
    ]);
    expect(await indicatorCoversUntil(db, "USD_BRL")).toBe("2026-09-30");
    expect(await indicatorCoversUntil(db, "IPCA_12M")).toBe("2026-10-31");
    await db.execute(sql`DELETE FROM market_indicators`);
    expect(await indicatorCoversUntil(db, "IPCA_12M")).toBeNull();
  });
});
