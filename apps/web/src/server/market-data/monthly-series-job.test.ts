import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb, getPool } from "../../db/client";
import {
  fixtureText,
  monthlySourcesFetch,
} from "../../../test/fake-monthly-sources";
import { readFreshness } from "./freshness";
import { runMonthlySeriesJob } from "./monthly-series-job";
import { upsertMarketIndicators } from "./market-indicators";
import { upsertMonthlyReturns } from "./monthly-returns";

const db = getDb();
const NOW = new Date("2026-11-22T15:00:00Z");
const LATER = new Date("2026-11-23T15:00:00Z");

type Row = {
  competence: string;
  asset_class: string;
  value: number;
  source: string;
};

async function returnRows(): Promise<Row[]> {
  const result = await db.execute<Row>(
    sql`SELECT competence, asset_class, value, source FROM monthly_returns ORDER BY competence, asset_class`,
  );
  return result.rows;
}

async function freshnessOf(source: string) {
  const rows = await readFreshness(db);
  return rows.find((row) => row.source === source);
}

/** `dados_v1.csv`: competência e as sete colunas, em fração. */
function referenceReturns(): Map<string, Record<string, number>> {
  const lines = fixtureText(
    "../../../../packages/core/test/fixtures/dados_v1.csv",
  )
    .trim()
    .split(/\r?\n/);
  const header = lines[0]?.split(",") ?? [];
  const reference = new Map<string, Record<string, number>>();
  for (const line of lines.slice(1)) {
    const cells = line.split(",");
    const competence = cells[0] ?? "";
    const values: Record<string, number> = {};
    header.slice(1).forEach((name, index) => {
      values[name] = Number(cells[index + 1]);
    });
    reference.set(competence, values);
  }
  return reference;
}

const TOLERANCE: Record<string, number> = {
  CDI: 1e-10,
  USD: 1e-10,
  IRFM: 1e-8,
  IMAB5: 1e-8,
  IMAB5P: 1e-8,
  IBOV: 1e-8,
  GLOBAL: 1e-5,
};

beforeEach(async () => {
  await db.execute(sql`DELETE FROM monthly_returns`);
  await db.execute(sql`DELETE FROM market_indicators`);
  await db.execute(sql`DELETE FROM source_freshness`);
});

afterAll(async () => {
  await getPool().end();
});

describe("runMonthlySeriesJob — paridade com dados_v1 (CA2, CA6)", () => {
  it("tabela vazia grava 84 linhas que coincidem com dados_v1.csv e nada do mês corrente", async () => {
    const calls: string[] = [];
    const result = await runMonthlySeriesJob({
      db,
      now: NOW,
      fetch: monthlySourcesFetch({ calls }),
      sleep: async () => {},
      log: () => {},
    });
    expect(result.end).toBe("2026-10");
    expect(result.sources.every((source) => source.ok)).toBe(true);

    const rows = await returnRows();
    expect(rows).toHaveLength(84);
    expect(
      rows.every(
        (row) => row.competence >= "2025-11" && row.competence <= "2026-10",
      ),
    ).toBe(true);

    const reference = referenceReturns();
    for (const row of rows) {
      const expected = reference.get(row.competence)?.[row.asset_class];
      expect(expected).toBeDefined();
      const tolerance = TOLERANCE[row.asset_class] ?? 1e-8;
      expect(Math.abs(row.value - (expected ?? NaN))).toBeLessThanOrEqual(
        tolerance,
      );
    }
  });
});

describe("runMonthlySeriesJob — idempotência (CA7)", () => {
  it("segunda execução com a janela completa não chama o fetch e só muda os timestamps", async () => {
    await runMonthlySeriesJob({
      db,
      now: NOW,
      fetch: monthlySourcesFetch(),
      sleep: async () => {},
      log: () => {},
    });
    const before = await returnRows();
    const calls: string[] = [];
    const second = await runMonthlySeriesJob({
      db,
      now: LATER,
      fetch: monthlySourcesFetch({ calls }),
      sleep: async () => {},
      log: () => {},
    });
    expect(calls).toEqual([]);
    expect(
      second.sources.every(
        (source) => source.ok && source.written.length === 0,
      ),
    ).toBe(true);
    expect(await returnRows()).toEqual(before);
    for (const source of ["cdi", "ptax", "anbima", "yahoo", "ipca"]) {
      const row = await freshnessOf(source);
      expect(row?.lastSuccessAt).toEqual(LATER);
      expect(row?.lastAttemptAt).toEqual(LATER);
    }
  });
});

describe("runMonthlySeriesJob — incremento (CA8)", () => {
  it("com 2025-11 a 2026-09 gravados, busca só o que falta e grava só 2026-10", async () => {
    const reference = referenceReturns();
    const existing = [];
    for (const [competence, values] of reference) {
      if (competence < "2025-11" || competence > "2026-09") continue;
      for (const assetClass of [
        "CDI",
        "USD",
        "IRFM",
        "IMAB5",
        "IMAB5P",
        "IBOV",
        "GLOBAL",
      ]) {
        existing.push({
          competence,
          assetClass: assetClass as never,
          value: values[assetClass] ?? 0,
          source: "cdi" as const,
        });
      }
    }
    await upsertMonthlyReturns(db, existing);
    // Os indicadores do termômetro também já estão gravados até 2026-09.
    await upsertMarketIndicators(
      db,
      existing
        .filter((row) => row.assetClass === "CDI")
        .flatMap((row) => [
          {
            competence: row.competence as never,
            indicator: "USD_BRL" as const,
            value: "5.1",
            source: "ptax" as const,
          },
          {
            competence: row.competence as never,
            indicator: "IPCA_12M" as const,
            value: "4.5",
            source: "ipca" as const,
          },
        ]),
    );

    const calls: string[] = [];
    const result = await runMonthlySeriesJob({
      db,
      now: NOW,
      fetch: monthlySourcesFetch({ calls }),
      sleep: async () => {},
      log: () => {},
    });

    const sgs3696 = calls.find((url) => url.includes("bcdata.sgs.3696")) ?? "";
    const sgs4391 = calls.find((url) => url.includes("bcdata.sgs.4391")) ?? "";
    const sgs13522 =
      calls.find((url) => url.includes("bcdata.sgs.13522")) ?? "";
    expect(sgs3696).toContain("dataInicial=01/09/2026");
    expect(sgs4391).toContain("dataInicial=01/10/2026");
    expect(sgs13522).toContain("dataInicial=01/10/2026");
    const anbimaDates = calls.filter((call) =>
      /^\d{4}-\d{2}-\d{2}$/.test(call),
    );
    expect(
      anbimaDates.every(
        (date) => date.startsWith("2026-09") || date.startsWith("2026-10"),
      ),
    ).toBe(true);
    expect(anbimaDates.some((date) => date.startsWith("2026-09"))).toBe(true);
    expect(
      result.sources.every(
        (source) =>
          source.ok &&
          JSON.stringify(source.ok && source.written) === '["2026-10"]',
      ),
    ).toBe(true);
  });
});

describe("runMonthlySeriesJob — mês corrente e cobertura (CA6, CA16)", () => {
  it("covers_until da yahoo fica no último mês que tem GLOBAL quando a ptax para em 2026-09", async () => {
    const result = await runMonthlySeriesJob({
      db,
      now: NOW,
      fetch: monthlySourcesFetch({ ptaxCutoff: "2026-10-01" }),
      sleep: async () => {},
      log: () => {},
    });
    const yahoo = result.sources.find((source) => source.source === "yahoo");
    expect(yahoo?.ok).toBe(true);
    expect((await freshnessOf("yahoo"))?.coversUntil).toBe("2026-09-30");
    const rows = await returnRows();
    expect(
      rows.some(
        (row) => row.competence === "2026-10" && row.asset_class === "IBOV",
      ),
    ).toBe(true);
    expect(
      rows.some(
        (row) => row.competence === "2026-10" && row.asset_class === "GLOBAL",
      ),
    ).toBe(false);
  });
});

describe("runMonthlySeriesJob — falha isolada (CA12, CA13, CA14)", () => {
  it("GLOBAL sem USD: ptax falha com 503, as outras gravam e yahoo fica sem covers_until", async () => {
    const result = await runMonthlySeriesJob({
      db,
      now: NOW,
      fetch: monthlySourcesFetch({
        fail: (url) =>
          url.includes("bcdata.sgs.3696")
            ? new Response("", { status: 503 })
            : null,
      }),
      sleep: async () => {},
      log: () => {},
    });
    expect(result.sources.find((s) => s.source === "ptax")).toMatchObject({
      ok: false,
      reason: "source",
    });
    expect(result.sources.find((s) => s.source === "cdi")?.ok).toBe(true);
    expect(result.sources.find((s) => s.source === "anbima")?.ok).toBe(true);
    const rows = await returnRows();
    expect(rows.some((row) => row.asset_class === "USD")).toBe(false);
    expect(rows.filter((row) => row.asset_class === "IBOV")).toHaveLength(12);
    expect(rows.some((row) => row.asset_class === "GLOBAL")).toBe(false);
    expect((await freshnessOf("ptax"))?.error).toBe("http 503");
    expect((await freshnessOf("yahoo"))?.error).toBeNull();
    expect((await freshnessOf("yahoo"))?.coversUntil).toBeNull();
  });

  it("anbima com falha de rede: as outras fontes gravam e anbima mantém o último sucesso", async () => {
    await runMonthlySeriesJob({
      db,
      now: NOW,
      fetch: monthlySourcesFetch(),
      sleep: async () => {},
      log: () => {},
    });
    const before = await freshnessOf("anbima");
    await db.execute(sql`DELETE FROM monthly_returns WHERE source = 'anbima'`);

    const result = await runMonthlySeriesJob({
      db,
      now: LATER,
      fetch: monthlySourcesFetch({
        fail: (url) =>
          url.includes("ima-sh-down") ? new TypeError("socket") : null,
      }),
      sleep: async () => {},
      log: () => {},
    });
    expect(result.sources.find((s) => s.source === "anbima")).toMatchObject({
      ok: false,
    });
    expect(result.sources.find((s) => s.source === "cdi")?.ok).toBe(true);
    const anbima = await freshnessOf("anbima");
    expect(anbima?.error).toBe("network");
    expect(anbima?.lastSuccessAt).toEqual(before?.lastSuccessAt);
    expect(anbima?.lastAttemptAt).toEqual(LATER);
    expect(anbima?.coversUntil).toBe(before?.coversUntil);
    for (const source of ["cdi", "ptax", "yahoo"]) {
      const row = await freshnessOf(source);
      expect(row?.lastSuccessAt).toEqual(LATER);
      expect(row?.error).toBeNull();
    }

    await runMonthlySeriesJob({
      db,
      now: LATER,
      fetch: monthlySourcesFetch(),
      sleep: async () => {},
      log: () => {},
    });
    const recovered = await freshnessOf("anbima");
    expect(recovered?.error).toBeNull();
    expect(recovered?.lastSuccessAt).toEqual(LATER);
    expect(recovered?.coversUntil).toBe("2026-10-31");
  });
});

describe("runMonthlySeriesJob — erro inesperado (CA15)", () => {
  it("erro de gravação fora do esperado grava unexpected e não vaza a mensagem", async () => {
    const lines: string[] = [];
    const result = await runMonthlySeriesJob({
      db,
      now: NOW,
      fetch: monthlySourcesFetch(),
      sleep: async () => {},
      log: (line) => lines.push(line),
      upsert: async (executor, rows) => {
        if (rows.some((row) => row.source === "anbima")) {
          throw new Error("detalhe-marcador");
        }
        return upsertMonthlyReturns(executor, rows);
      },
    });
    expect(result.sources.find((s) => s.source === "anbima")).toMatchObject({
      ok: false,
      reason: "unexpected",
    });
    expect(result.sources.find((s) => s.source === "cdi")?.ok).toBe(true);
    expect((await freshnessOf("anbima"))?.error).toBe("unexpected");
    expect(JSON.stringify(result)).not.toContain("detalhe-marcador");
    expect(lines.join("\n")).not.toContain("detalhe-marcador");
  });
});

type IndicatorRow = {
  competence: string;
  indicator: string;
  value: string;
  source: string;
};

async function indicatorRows(indicator: string): Promise<IndicatorRow[]> {
  const result = await db.execute<IndicatorRow>(
    sql`SELECT competence, indicator, value, source FROM market_indicators WHERE indicator = ${indicator} ORDER BY competence`,
  );
  return result.rows;
}

const WINDOW = [
  "2025-11",
  "2025-12",
  "2026-01",
  "2026-02",
  "2026-03",
  "2026-04",
  "2026-05",
  "2026-06",
  "2026-07",
  "2026-08",
  "2026-09",
  "2026-10",
];

function outcome(
  result: Awaited<ReturnType<typeof runMonthlySeriesJob>>,
  source: string,
) {
  return result.sources.find((s) => s.source === source);
}

/** `USD` da janela inteira como carga histórica (`source = seed`). */
async function seedUsd(): Promise<void> {
  await upsertMonthlyReturns(
    db,
    WINDOW.map((competence) => ({
      competence: competence as never,
      assetClass: "USD" as const,
      value: 0.0123,
      source: "seed" as never,
    })),
  );
}

describe("runMonthlySeriesJob — nível da PTAX (SPEC-58 CA3)", () => {
  it("com USD seed na janela e sem USD_BRL, grava os 12 níveis com o texto da SGS e não regrava o USD", async () => {
    await seedUsd();
    const before = (await returnRows()).filter(
      (row) => row.asset_class === "USD",
    );
    const calls: string[] = [];
    const result = await runMonthlySeriesJob({
      db,
      now: NOW,
      fetch: monthlySourcesFetch({ calls }),
      sleep: async () => {},
      log: () => {},
    });
    expect(outcome(result, "ptax")).toMatchObject({
      ok: true,
      written: WINDOW,
    });
    const levels = await indicatorRows("USD_BRL");
    expect(levels.map((row) => row.competence)).toEqual(WINDOW);
    expect(levels.every((row) => row.source === "ptax")).toBe(true);
    // Texto da SGS (`5.3338`, `5.4212`), em numeric(10,4), sem ponto flutuante.
    expect(levels[0]?.value).toBe("5.3338");
    expect(levels[11]?.value).toBe("5.4212");
    expect(levels.some((row) => row.competence === "2026-11")).toBe(false);
    expect(
      (await returnRows()).filter((row) => row.asset_class === "USD"),
    ).toEqual(before);
    expect(before.every((row) => row.source === "seed")).toBe(true);
  });
});

describe("runMonthlySeriesJob — fonte ipca (SPEC-58 CA4, CA5)", () => {
  it("CA4: sem IPCA_12M, grava a janela, descarta o mês corrente e registra o frescor", async () => {
    const result = await runMonthlySeriesJob({
      db,
      now: NOW,
      fetch: monthlySourcesFetch({
        ipcaExtra: [{ data: "01/11/2026", valor: "4.70" }],
      }),
      sleep: async () => {},
      log: () => {},
    });
    expect(result.sources.map((s) => s.source)).toEqual([
      "cdi",
      "ptax",
      "anbima",
      "yahoo",
      "ipca",
    ]);
    expect(outcome(result, "ipca")).toEqual({
      source: "ipca",
      ok: true,
      written: WINDOW,
      coversUntil: "2026-10-31",
    });
    const rows = await indicatorRows("IPCA_12M");
    expect(rows.map((row) => row.competence)).toEqual(WINDOW);
    expect(rows.every((row) => row.source === "ipca")).toBe(true);
    expect(rows[11]?.value).toBe("4.6300");
    const freshness = await freshnessOf("ipca");
    expect(freshness?.coversUntil).toBe("2026-10-31");
    expect(freshness?.lastSuccessAt).toEqual(NOW);
    expect(freshness?.error).toBeNull();
  });

  it("CA5: IPCA de fim ainda não publicado: sucesso sem ele e a próxima execução pede só ele", async () => {
    const first = await runMonthlySeriesJob({
      db,
      now: NOW,
      fetch: monthlySourcesFetch({ ipcaCutoff: "2026-10-01" }),
      sleep: async () => {},
      log: () => {},
    });
    expect(outcome(first, "ipca")).toEqual({
      source: "ipca",
      ok: true,
      written: WINDOW.slice(0, 11),
      coversUntil: "2026-09-30",
    });

    const calls: string[] = [];
    const second = await runMonthlySeriesJob({
      db,
      now: LATER,
      fetch: monthlySourcesFetch({ calls }),
      sleep: async () => {},
      log: () => {},
    });
    const ipcaCalls = calls.filter((url) => url.includes("bcdata.sgs.13522"));
    expect(ipcaCalls).toHaveLength(1);
    expect(ipcaCalls[0]).toContain("dataInicial=01/10/2026");
    expect(outcome(second, "ipca")).toEqual({
      source: "ipca",
      ok: true,
      written: ["2026-10"],
      coversUntil: "2026-10-31",
    });

    const thirdCalls: string[] = [];
    const third = await runMonthlySeriesJob({
      db,
      now: LATER,
      fetch: monthlySourcesFetch({ calls: thirdCalls }),
      sleep: async () => {},
      log: () => {},
    });
    expect(thirdCalls.some((url) => url.includes("bcdata.sgs.13522"))).toBe(
      false,
    );
    expect(outcome(third, "ipca")).toMatchObject({ ok: true, written: [] });
  });
});

describe("runMonthlySeriesJob — falhas da fonte ipca e da ptax (SPEC-58 CA6)", () => {
  it("falha da SGS no IPCA grava só a tentativa e o erro, mantém o último sucesso e não impede as outras fontes", async () => {
    await runMonthlySeriesJob({
      db,
      now: NOW,
      fetch: monthlySourcesFetch({ ipcaCutoff: "2026-10-01" }),
      sleep: async () => {},
      log: () => {},
    });
    const before = await freshnessOf("ipca");
    await db.execute(sql`DELETE FROM monthly_returns`);
    await db.execute(
      sql`DELETE FROM market_indicators WHERE indicator = 'USD_BRL'`,
    );

    const result = await runMonthlySeriesJob({
      db,
      now: LATER,
      fetch: monthlySourcesFetch({
        fail: (url) =>
          url.includes("bcdata.sgs.13522")
            ? new Response("", { status: 503 })
            : null,
      }),
      sleep: async () => {},
      log: () => {},
    });
    expect(outcome(result, "ipca")).toEqual({
      source: "ipca",
      ok: false,
      reason: "source",
    });
    for (const source of ["cdi", "ptax", "anbima", "yahoo"]) {
      expect(outcome(result, source)?.ok).toBe(true);
    }
    expect(await returnRows()).toHaveLength(84);
    expect(await indicatorRows("USD_BRL")).toHaveLength(12);
    const after = await freshnessOf("ipca");
    expect(after?.error).toBe("http 503");
    expect(after?.lastAttemptAt).toEqual(LATER);
    expect(after?.lastSuccessAt).toEqual(before?.lastSuccessAt);
    expect(after?.coversUntil).toBe("2026-09-30");
    expect(await indicatorRows("IPCA_12M")).toHaveLength(11);
  });

  it("falha no upsert da fonte ptax não deixa nem o retorno USD nem o nível USD_BRL gravados", async () => {
    const result = await runMonthlySeriesJob({
      db,
      now: NOW,
      fetch: monthlySourcesFetch(),
      sleep: async () => {},
      log: () => {},
      upsert: async (executor, rows) => {
        if (rows.some((row) => row.source === "ptax")) {
          throw new Error("falha-no-upsert");
        }
        return upsertMonthlyReturns(executor, rows);
      },
    });
    expect(outcome(result, "ptax")).toMatchObject({
      ok: false,
      reason: "unexpected",
    });
    expect((await returnRows()).some((row) => row.asset_class === "USD")).toBe(
      false,
    );
    expect(await indicatorRows("USD_BRL")).toEqual([]);
    expect(outcome(result, "ipca")?.ok).toBe(true);
  });
});

describe("runMonthlySeriesJob — RN-20: termômetro não toca o que opera (SPEC-58 CA14)", () => {
  it("RN-20: as fontes ptax e ipca não alteram selic_target, preferences, positions nem month_closes, e a ipca não escreve em monthly_returns", async () => {
    const snapshot = async () => {
      const tables = [
        "selic_target",
        "preferences",
        "positions",
        "month_closes",
      ];
      const out: Record<string, unknown> = {};
      for (const table of tables) {
        const result = await db.execute(
          sql.raw(`SELECT * FROM ${table} ORDER BY 1`),
        );
        out[table] = result.rows;
      }
      return out;
    };
    await db.execute(
      sql`INSERT INTO selic_target (date, value) VALUES ('2026-11-21', 15.00) ON CONFLICT DO NOTHING`,
    );
    const before = await snapshot();
    const ipcaWrites: string[] = [];
    await runMonthlySeriesJob({
      db,
      now: NOW,
      fetch: monthlySourcesFetch(),
      sleep: async () => {},
      log: () => {},
      upsert: async (executor, rows) => {
        for (const row of rows) {
          if ((row.source as string) === "ipca")
            ipcaWrites.push(row.competence);
        }
        return upsertMonthlyReturns(executor, rows);
      },
    });
    expect(await snapshot()).toEqual(before);
    expect(ipcaWrites).toEqual([]);
    expect(
      (await returnRows()).some((row) => (row.source as string) === "ipca"),
    ).toBe(false);
    await db.execute(sql`DELETE FROM selic_target WHERE date = '2026-11-21'`);
  });
});
