import { describe, expect, it } from "vitest";
import { YahooError, fetchYahooMonthly } from "../src/yahoo";

const sleep = async () => {};

/** Candle de 1º de mês às 03:00 UTC, ou seja, 00:00 em São Paulo. */
function firstOfMonthS(year: number, month: number): number {
  return Date.UTC(year, month - 1, 1, 3) / 1000;
}

function chart(
  timestamps: number[],
  closes: (number | null)[],
  adjcloses?: (number | null)[],
) {
  return {
    chart: {
      result: [
        {
          timestamp: timestamps,
          indicators: {
            quote: [{ close: closes }],
            ...(adjcloses ? { adjclose: [{ adjclose: adjcloses }] } : {}),
          },
        },
      ],
    },
  };
}

function jsonFetch(body: unknown, status = 200): typeof fetch {
  return (async () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    })) as typeof fetch;
}

describe("fetchYahooMonthly (CA11)", () => {
  it("timestamp de 2026-10-01T03:00:00Z vira a competência 2026-10", async () => {
    const series = await fetchYahooMonthly(
      "^BVSP",
      "close",
      { start: "2026-10", before: "2026-11" },
      {
        fetch: jsonFetch(chart([firstOfMonthS(2026, 10)], [150000])),
        sleep,
      },
    );
    expect(series).toEqual([{ competence: "2026-10", value: 150000 }]);
  });

  it("devolve só competências menores que before, sem o candle parcial do mês corrente", async () => {
    const series = await fetchYahooMonthly(
      "^BVSP",
      "close",
      { start: "2026-09", before: "2026-11" },
      {
        fetch: jsonFetch(
          chart(
            [
              firstOfMonthS(2026, 9),
              firstOfMonthS(2026, 10),
              firstOfMonthS(2026, 11),
            ],
            [1, 2, 3],
          ),
        ),
        sleep,
      },
    );
    expect(series.map((point) => point.competence)).toEqual([
      "2026-09",
      "2026-10",
    ]);
  });

  it("null numa competência pedida é falha de esquema", async () => {
    await expect(
      fetchYahooMonthly(
        "^BVSP",
        "close",
        { start: "2026-09", before: "2026-10" },
        { fetch: jsonFetch(chart([firstOfMonthS(2026, 9)], [null])), sleep },
      ),
    ).rejects.toMatchObject({ kind: "schema" });
  });

  it("duas entradas na mesma competência fechada são falha de esquema", async () => {
    await expect(
      fetchYahooMonthly(
        "^BVSP",
        "close",
        { start: "2026-09", before: "2026-10" },
        {
          fetch: jsonFetch(
            chart(
              [firstOfMonthS(2026, 9), firstOfMonthS(2026, 9) + 3600],
              [1, 2],
            ),
          ),
          sleep,
        },
      ),
    ).rejects.toBeInstanceOf(YahooError);
  });

  it("tamanhos diferentes entre timestamp e close são falha de esquema", async () => {
    await expect(
      fetchYahooMonthly(
        "^BVSP",
        "close",
        { start: "2026-09", before: "2026-10" },
        {
          fetch: jsonFetch({
            chart: {
              result: [
                {
                  timestamp: [firstOfMonthS(2026, 9), firstOfMonthS(2026, 10)],
                  indicators: { quote: [{ close: [1] }] },
                },
              ],
            },
          }),
          sleep,
        },
      ),
    ).rejects.toMatchObject({ kind: "schema", detail: "tamanhos-diferentes" });
  });

  it("campo adjclose lê a série de adjclose", async () => {
    const series = await fetchYahooMonthly(
      "VT",
      "adjclose",
      { start: "2026-09", before: "2026-10" },
      {
        fetch: jsonFetch(chart([firstOfMonthS(2026, 9)], [100], [80])),
        sleep,
      },
    );
    expect(series).toEqual([{ competence: "2026-09", value: 80 }]);
  });

  it("HTTP 429 falha na primeira tentativa com http 429", async () => {
    let calls = 0;
    const tooMany = (async () => {
      calls += 1;
      return new Response("", { status: 429 });
    }) as typeof fetch;
    await expect(
      fetchYahooMonthly(
        "^BVSP",
        "close",
        { start: "2026-09", before: "2026-10" },
        { fetch: tooMany, sleep },
      ),
    ).rejects.toMatchObject({ kind: "http", status: 429 });
    expect(calls).toBe(1);
  });
});
