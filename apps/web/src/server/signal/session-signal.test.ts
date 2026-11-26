import { sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, getPool } from "../../db/client";
import { focusSelic, marketIndicators, selicTarget } from "../../db/schema";
import { loadSessionPlan } from "../plan/session-plan";
import { createPositionsRepository } from "../positions/repository";
import { loadSessionSignal } from "./session-signal";

// Só a sessão é simulada: a leitura da tela e a do plano usam o Postgres de teste.
const USER = "signal-focus-user";
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({ redirect: () => undefined }));
vi.mock("../auth/session", () => ({ readSessionUserId: async () => USER }));

const db = getDb();
const NOW = new Date("2026-11-23T15:00:00Z");
const TABLES = [
  "focus_selic",
  "market_indicators",
  "selic_target",
  "source_freshness",
  "monthly_returns",
  "positions",
  "preferences",
  "month_closes",
];

const SERIES = {
  dentro: [{ date: "2026-10-31", value: "14.50" }],
  fora: [
    { date: "2026-09-01", value: "14.50" },
    { date: "2026-10-31", value: "14.75" },
  ],
  desatualizada: [{ date: "2026-09-30", value: "14.50" }],
};

// Medianas que indicam alta em relação à meta gravada.
const SURVEY = [
  "R8/2026",
  "R1/2027",
  "R2/2027",
  "R3/2027",
  "R4/2027",
  "R5/2027",
  "R6/2027",
  "R7/2027",
].map((meeting, index) => ({
  surveyDate: "2026-11-20",
  meeting,
  median: `${15 + index}.2500`,
}));

async function snapshot() {
  const tables: Record<string, unknown[]> = {};
  for (const table of TABLES) {
    const result = await db.execute(
      sql.raw(`SELECT * FROM ${table} t ORDER BY t::text`),
    );
    tables[table] = result.rows;
  }
  return tables;
}

async function seed(series: keyof typeof SERIES) {
  await db.insert(selicTarget).values(SERIES[series]);
  await createPositionsRepository(db).replace(
    USER,
    (
      [
        ["LCI Banco X", "CDI", 12_000_000],
        ["BOVA11", "IBOV", 4_000_000],
        ["B5P211", "IMAB5", 9_500_000],
      ] as const
    ).map(([code, assetClass, valueCents]) => ({
      code,
      description: "",
      assetClass,
      mapping: "automatic" as const,
      valueCents,
      averagePriceCents: null,
      quantity: null,
    })),
    NOW,
  );
}

async function clear() {
  await db.execute(sql`TRUNCATE TABLE "user" CASCADE`);
  await db.execute(sql`DELETE FROM selic_target`);
  await db.execute(sql`DELETE FROM focus_selic`);
  await db.execute(sql`DELETE FROM market_indicators`);
}

beforeEach(async () => {
  await clear();
  await db.execute(
    sql`INSERT INTO "user" (id, name, email) VALUES (${USER}, 'Teste', 'focus@example.test')`,
  );
});

afterAll(async () => {
  await clear();
  await getPool().end();
});

describe("loadSessionSignal: Focus (SPEC-55)", () => {
  it("CA5: lê a pesquisa mais recente de focus_selic, sem chamada externa e sem gravar", async () => {
    await seed("desatualizada");
    await db
      .insert(focusSelic)
      .values([
        { surveyDate: "2026-11-13", meeting: "R8/2026", median: "9.0000" },
        ...SURVEY,
      ]);
    const before = await snapshot();
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new Error("chamada externa"));

    const view = await loadSessionSignal(NOW);

    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
    expect(await snapshot()).toEqual(before);
    expect(view.status).toBe("stale");
    expect(view.focus).toEqual({
      surveyDate: "2026-11-20",
      next: { meeting: "R8/2026", median: "15.2500" },
      eighthAhead: { meeting: "R7/2027", median: "22.2500" },
    });
  });

  for (const series of ["dentro", "fora"] as const) {
    it(`RN-20 (CA6): com o sinal ${series}, o Focus não muda estado, pesos, simulação nem ordens do plano`, async () => {
      await seed(series);
      const withoutSignal = await loadSessionSignal(NOW);
      const withoutPlan = await loadSessionPlan(NOW);
      expect(withoutSignal.focus).toBeNull();
      expect(withoutSignal.status).toBe("ready");
      expect(withoutPlan.status).toBe("ready");

      await db.insert(focusSelic).values(SURVEY);
      const withSignal = await loadSessionSignal(NOW);
      const withPlan = await loadSessionPlan(NOW);

      expect(withSignal.focus).not.toBeNull();
      expect({ ...withSignal, focus: null }).toEqual(withoutSignal);
      expect(withPlan).toEqual(withoutPlan);
    });
  }
});

const INDICATORS = [
  {
    competence: "2026-09",
    indicator: "USD_BRL",
    value: "5.1809",
    source: "ptax",
  },
  {
    competence: "2026-10",
    indicator: "USD_BRL",
    value: "5.4212",
    source: "ptax",
  },
  {
    competence: "2026-09",
    indicator: "IPCA_12M",
    value: "4.5800",
    source: "ipca",
  },
];

describe("loadSessionSignal: termômetro de câmbio e inflação (SPEC-58)", () => {
  it("CA15: lê o último ponto de cada indicador do banco, sem chamada externa e sem gravar", async () => {
    await seed("dentro");
    await db.insert(marketIndicators).values(INDICATORS);
    const before = await snapshot();
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new Error("chamada externa"));

    const view = await loadSessionSignal(NOW);

    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
    expect(await snapshot()).toEqual(before);
    expect(view.thermometer).toEqual({
      usdBrl: { competence: "2026-10", value: "5.4212" },
      ipca12m: { competence: "2026-09", value: "4.5800" },
    });
  });

  for (const series of ["dentro", "fora"] as const) {
    it(`RN-20 (CA13): com o sinal ${series}, o termômetro não muda a vista da Sinais além do próprio campo nem a do Plano`, async () => {
      await seed(series);
      const withoutSignal = await loadSessionSignal(NOW);
      const withoutPlan = await loadSessionPlan(NOW);
      expect(withoutSignal.thermometer).toEqual({
        usdBrl: null,
        ipca12m: null,
      });
      expect(withoutSignal.status).toBe("ready");
      expect(withoutPlan.status).toBe("ready");

      await db.insert(marketIndicators).values(INDICATORS);
      const withSignal = await loadSessionSignal(NOW);
      const withPlan = await loadSessionPlan(NOW);

      expect(withSignal.thermometer.usdBrl).not.toBeNull();
      expect(withSignal.thermometer.ipca12m).not.toBeNull();
      expect({
        ...withSignal,
        thermometer: { usdBrl: null, ipca12m: null },
      }).toEqual(withoutSignal);
      expect(withPlan).toEqual(withoutPlan);
    });
  }
});
