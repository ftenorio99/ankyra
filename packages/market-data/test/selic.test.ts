import { describe, expect, it } from "vitest";
import { SgsError, fetchSelicTarget, type SgsFetchOptions } from "../src";

type Call = { url: string };

function response(body: unknown, status = 200): Response {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: async () => body,
  } as unknown as Response;
}

function fakeFetch(bodies: Array<Response | (() => Promise<Response>)>) {
  const calls: Call[] = [];
  let index = 0;
  const impl = (async (url: string) => {
    calls.push({ url });
    const next = bodies[index];
    index += 1;
    if (!next) throw new Error("chamada além das respostas gravadas");
    return typeof next === "function" ? next() : next;
  }) as unknown as typeof fetch;
  return { impl, calls };
}

function options(
  overrides: SgsFetchOptions & { fetch: typeof fetch },
): SgsFetchOptions & { sleeps: number[]; lines: string[] } {
  const sleeps: number[] = [];
  const lines: string[] = [];
  return {
    ...overrides,
    sleeps,
    lines,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    log: (line) => {
      lines.push(line);
    },
  };
}

describe("fetchSelicTarget (CA10)", () => {
  it("consulta a série 432 a partir de 2010-01-01 quando o início não é informado", async () => {
    const { impl, calls } = fakeFetch([response([])]);
    const result = await fetchSelicTarget(
      { end: "2019-12-31" },
      options({ fetch: impl }),
    );
    expect(result).toEqual([]);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(
      "https://api.bcb.gov.br/dados/serie/bcdata.sgs.432/dados?formato=json&dataInicial=01/01/2010&dataFinal=31/12/2019",
    );
  });

  it.each(["-1.00", "10000.00", "14.255", "abc"])(
    "recusa o valor %s com erro schema",
    async (value) => {
      const { impl, calls } = fakeFetch([
        response([{ data: "02/01/2010", valor: value }]),
      ]);
      const opts = options({ fetch: impl });
      const error = await fetchSelicTarget({ end: "2019-12-31" }, opts).catch(
        (thrown: unknown) => thrown,
      );
      expect(calls).toHaveLength(1);
      expect(error).toBeInstanceOf(SgsError);
      expect(error).toMatchObject({ kind: "schema", series: 432 });
      expect(opts.lines.some((line) => line.includes("tipo=schema"))).toBe(
        true,
      );
      expect(opts.lines.join("\n")).toContain("serie=432");
    },
  );
});
