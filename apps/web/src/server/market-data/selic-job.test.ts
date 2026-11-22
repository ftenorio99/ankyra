import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb, getPool } from "../../db/client";
import {
  fakeFetch,
  recordedSelicResponses,
  sgsPoint,
  sgsResponse,
} from "../../../test/fake-sgs";
import { readFreshness } from "./freshness";
import { detectSelicChange, runSelicJob } from "./selic-job";
import { upsertSelicTarget } from "./selic-target";

const db = getDb();
const T1 = new Date("2026-11-23T02:30:00Z");
const T2 = new Date("2026-11-23T23:00:00Z");
const T3 = new Date("2026-11-24T23:00:00Z");

async function selicRows(): Promise<Array<{ date: string; value: string }>> {
  const result = await db.execute<{ date: string; value: string }>(
    sql`SELECT date::text AS date, value::text AS value FROM selic_target ORDER BY date`,
  );
  return result.rows;
}

async function selicFreshness() {
  const rows = await readFreshness(db);
  return rows.find((row) => row.source === "selic");
}

function run(
  now: Date,
  responses: Parameters<typeof fakeFetch>[0],
  lines: string[] = [],
) {
  const fake = fakeFetch(responses);
  const result = runSelicJob({
    db,
    now,
    fetch: fake.fetch,
    sleep: async () => {},
    log: (line) => lines.push(line),
  });
  return { result, urls: fake.urls };
}

/** Duas janelas: a primeira (2010–2019) vazia e a segunda com os pontos dados. */
function recentWindow(points: Array<[string, string]>) {
  return [
    sgsResponse([]),
    sgsResponse(points.map(([date, value]) => sgsPoint(date, value))),
  ];
}

const failing = (count: number, response: () => Response) =>
  Array.from({ length: count }, () => response);

beforeEach(async () => {
  await db.execute(sql`DELETE FROM selic_target`);
  await db.execute(sql`DELETE FROM source_freshness`);
});

afterAll(async () => {
  await getPool().end();
});

describe("runSelicJob — carga inicial (CA6, CA7)", () => {
  it("grava os pontos e o frescor e marca cargaInicial", async () => {
    const { result, urls } = run(T1, recordedSelicResponses());
    expect(await result).toEqual({
      ok: true,
      points: 5,
      coversUntil: "2026-11-19",
      initialLoad: true,
      change: null,
    });
    expect(await selicRows()).toEqual([
      { date: "2010-01-01", value: "8.75" },
      { date: "2010-01-02", value: "8.75" },
      { date: "2019-12-31", value: "4.50" },
      { date: "2020-01-01", value: "4.50" },
      { date: "2026-11-19", value: "15.00" },
    ]);
    expect(await selicFreshness()).toEqual({
      source: "selic",
      lastSuccessAt: T1,
      lastAttemptAt: T1,
      coversUntil: "2026-11-19",
      error: null,
    });
    // CA7: 2026-11-23T02:30Z ainda é 22/11 em São Paulo.
    expect(urls.at(-1)).toContain("dataFinal=22/11/2026");
  });
});

describe("runSelicJob — idempotência (CA8)", () => {
  it("a segunda execução muda só os timestamps", async () => {
    await run(T1, recordedSelicResponses()).result;
    const before = await selicRows();
    const second = await run(T2, recordedSelicResponses()).result;
    expect(second).toMatchObject({
      ok: true,
      initialLoad: false,
      change: null,
    });
    expect(await selicRows()).toEqual(before);
    expect(await selicFreshness()).toEqual({
      source: "selic",
      lastSuccessAt: T2,
      lastAttemptAt: T2,
      coversUntil: "2026-11-19",
      error: null,
    });
  });
});

describe("runSelicJob — mudança da Selic", () => {
  beforeEach(async () => {
    await upsertSelicTarget(db, [{ date: "2026-11-05", value: "15.00" }]);
  });

  it("RN-21: devolve a primeira mudança depois do último ponto gravado (CA9)", async () => {
    const result = await run(
      T1,
      recentWindow([
        ["2026-11-05", "15.00"],
        ["2026-11-06", "14.75"],
        ["2026-11-07", "14.75"],
      ]),
    ).result;
    expect(result).toMatchObject({
      ok: true,
      initialLoad: false,
      coversUntil: "2026-11-07",
      change: {
        date: "2026-11-06",
        previousValue: "15.00",
        newValue: "14.75",
      },
    });
  });

  it("RN-21: pontos posteriores com o mesmo valor não são mudança (CA10a)", async () => {
    const result = await run(
      T1,
      recentWindow([
        ["2026-11-06", "15.00"],
        ["2026-11-07", "15.00"],
      ]),
    ).result;
    expect(result).toMatchObject({ ok: true, change: null });
  });

  it("RN-21: sem ponto posterior não há mudança (CA10b)", async () => {
    const result = await run(T1, recentWindow([["2026-11-05", "15.00"]]))
      .result;
    expect(result).toMatchObject({
      ok: true,
      change: null,
      coversUntil: "2026-11-05",
    });
  });

  it("RN-21: revisão de data anterior não é mudança, mas é gravada (CA10c)", async () => {
    await upsertSelicTarget(db, [{ date: "2026-11-04", value: "15.00" }]);
    const result = await run(
      T1,
      recentWindow([
        ["2026-11-04", "14.50"],
        ["2026-11-05", "15.00"],
        ["2026-11-06", "15.00"],
      ]),
    ).result;
    expect(result).toMatchObject({ ok: true, change: null });
    expect(await selicRows()).toEqual([
      { date: "2026-11-04", value: "14.50" },
      { date: "2026-11-05", value: "15.00" },
      { date: "2026-11-06", value: "15.00" },
    ]);
  });

  it("RN-21: 15 no SGS contra 15.00 gravado não é mudança (CA10d)", async () => {
    const result = await run(T1, recentWindow([["2026-11-06", "15"]])).result;
    expect(result).toMatchObject({ ok: true, change: null });
  });
});

describe("detectSelicChange", () => {
  it("RN-21: carga inicial nunca é mudança", () => {
    expect(
      detectSelicChange(null, [{ date: "2026-11-06", value: "14.75" }]),
    ).toBeNull();
  });
});

describe("runSelicJob — falha da fonte (CA11, CA12)", () => {
  it("mantém o último sucesso e grava http 503, network e schema", async () => {
    await run(T1, recordedSelicResponses()).result;
    const before = await selicRows();

    const cases: Array<[Parameters<typeof fakeFetch>[0], string]> = [
      [failing(3, () => sgsResponse({}, 503)), "http 503"],
      [
        failing(3, () => {
          throw new TypeError("fetch failed");
        }),
        "network",
      ],
      [[sgsResponse({ inesperado: true })], "schema"],
    ];
    for (const [responses, code] of cases) {
      const result = await run(T2, responses).result;
      expect(result).toEqual({ ok: false, reason: "source" });
      expect(await selicRows()).toEqual(before);
      expect(await selicFreshness()).toEqual({
        source: "selic",
        lastSuccessAt: T1,
        lastAttemptAt: T2,
        coversUntil: "2026-11-19",
        error: code,
      });
    }
  });

  it("um sucesso depois da falha limpa o erro (CA12)", async () => {
    await run(
      T1,
      failing(3, () => sgsResponse({}, 503)),
    ).result;
    expect(await selicFreshness()).toEqual({
      source: "selic",
      lastSuccessAt: null,
      lastAttemptAt: T1,
      coversUntil: null,
      error: "http 503",
    });
    await run(T2, recordedSelicResponses()).result;
    expect(await selicFreshness()).toEqual({
      source: "selic",
      lastSuccessAt: T2,
      lastAttemptAt: T2,
      coversUntil: "2026-11-19",
      error: null,
    });
  });
});

describe("runSelicJob — falha inesperada (CA13)", () => {
  it("grava unexpected e não vaza a mensagem do erro", async () => {
    await run(T1, recordedSelicResponses()).result;
    const lines: string[] = [];
    const result = await runSelicJob({
      db,
      now: T3,
      load: async () => {
        throw new Error("detalhe-marcador");
      },
      log: (line) => lines.push(line),
    });
    expect(result).toEqual({ ok: false, reason: "unexpected" });
    expect(JSON.stringify(result)).not.toContain("detalhe-marcador");
    expect(lines.join("\n")).not.toContain("detalhe-marcador");
    expect(lines.join("\n")).toContain("classe=Error");
    expect(await selicFreshness()).toEqual({
      source: "selic",
      lastSuccessAt: T1,
      lastAttemptAt: T3,
      coversUntil: "2026-11-19",
      error: "unexpected",
    });
  });
});

describe("runSelicJob — sem vazamento de valores da série (CA14)", () => {
  it("nem o log nem o erro gravado trazem valores da série", async () => {
    const lines: string[] = [];
    await run(T1, recentWindow([["2026-11-06", "4321.98"]]), lines).result;
    await run(
      T2,
      [
        sgsResponse([]),
        sgsResponse([
          sgsPoint("2026-11-07", "1234.56"),
          { data: "08/11/2026", valor: "9876.5x" },
        ]),
      ],
      lines,
    ).result;
    const freshness = await selicFreshness();
    expect(freshness?.error).toBe("schema");
    const text = [...lines, freshness?.error ?? ""].join("\n");
    for (const marker of ["4321", "1234.56", "9876"]) {
      expect(text).not.toContain(marker);
    }
  });
});
