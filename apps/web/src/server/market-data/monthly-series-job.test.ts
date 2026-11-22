import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb, getPool } from "../../db/client";
import {
  fixtureText,
  monthlySourcesFetch,
} from "../../../test/fake-monthly-sources";
import { readFreshness } from "./freshness";
import { runMonthlySeriesJob } from "./monthly-series-job";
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
    for (const source of ["cdi", "ptax", "anbima", "yahoo"]) {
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
    expect(sgs3696).toContain("dataInicial=01/09/2026");
    expect(sgs4391).toContain("dataInicial=01/10/2026");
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
