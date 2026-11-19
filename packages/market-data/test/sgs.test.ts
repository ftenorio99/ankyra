import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  BROWSER_USER_AGENT,
  SgsError,
  fetchSgsSeries,
  splitWindows,
  type SgsFetchOptions,
  type SgsPoint,
} from "../src";

const fixture = (name: string): unknown =>
  JSON.parse(
    readFileSync(
      fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)),
      "utf8",
    ),
  );

const series2010 = fixture("sgs-432-2010-2019.json");
const series2020 = fixture("sgs-432-2020-2026.json");

const URL_2010 =
  "https://api.bcb.gov.br/dados/serie/bcdata.sgs.432/dados?formato=json&dataInicial=01/01/2010&dataFinal=31/12/2019";
const URL_2020 =
  "https://api.bcb.gov.br/dados/serie/bcdata.sgs.432/dados?formato=json&dataInicial=01/01/2020&dataFinal=19/11/2026";

type Call = { url: string; init: RequestInit | undefined };

function response(body: unknown, status = 200): Response {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: async () => body,
  } as unknown as Response;
}

/** `fetch` falso que devolve os corpos na ordem e registra as chamadas. */
function fakeFetch(bodies: Array<Response | (() => Promise<Response>)>) {
  const calls: Call[] = [];
  let index = 0;
  const impl = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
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

describe("splitWindows (CA1)", () => {
  it("divide 2010-01-01 a 2026-11-19 em duas janelas", () => {
    expect(splitWindows("2010-01-01", "2026-11-19")).toEqual([
      { start: "2010-01-01", end: "2019-12-31" },
      { start: "2020-01-01", end: "2026-11-19" },
    ]);
  });

  it("mantém uma janela só em dez anos exatos", () => {
    expect(splitWindows("2010-01-01", "2019-12-31")).toEqual([
      { start: "2010-01-01", end: "2019-12-31" },
    ]);
  });

  it("cria uma janela de um dia no dia seguinte ao limite", () => {
    expect(splitWindows("2010-01-01", "2020-01-01")).toEqual([
      { start: "2010-01-01", end: "2019-12-31" },
      { start: "2020-01-01", end: "2020-01-01" },
    ]);
  });

  it("trata o 29/02 quando o ano de destino não é bissexto", () => {
    expect(splitWindows("2012-02-29", "2030-01-01")).toEqual([
      { start: "2012-02-29", end: "2022-02-28" },
      { start: "2022-03-01", end: "2030-01-01" },
    ]);
  });

  it("devolve uma janela de um dia para o mesmo dia", () => {
    expect(splitWindows("2026-11-19", "2026-11-19")).toEqual([
      { start: "2026-11-19", end: "2026-11-19" },
    ]);
  });
});

describe("fetchSgsSeries (CA2)", () => {
  it("recusa intervalo invertido sem chamar o fetch", async () => {
    const { impl, calls } = fakeFetch([]);
    await expect(
      fetchSgsSeries(432, "2020-01-01", "2019-12-31", {
        fetch: impl,
        sleep: async () => {},
      }),
    ).rejects.toBeInstanceOf(RangeError);
    expect(calls).toHaveLength(0);
  });

  it.each(["2026-13-01", "2026-02-30"])(
    "recusa a data inválida %s sem chamar o fetch",
    async (date) => {
      const { impl, calls } = fakeFetch([]);
      await expect(
        fetchSgsSeries(432, date, date, {
          fetch: impl,
          sleep: async () => {},
        }),
      ).rejects.toBeInstanceOf(RangeError);
      expect(calls).toHaveLength(0);
    },
  );
});

describe("fetchSgsSeries (CA3)", () => {
  it("consulta as duas janelas em ordem, com as URLs e os cabeçalhos certos", async () => {
    const { impl, calls } = fakeFetch([
      response(series2010),
      response(series2020),
    ]);
    const result = await fetchSgsSeries(
      432,
      "2010-01-01",
      "2026-11-19",
      options({ fetch: impl }),
    );

    expect(calls.map((call) => call.url)).toEqual([URL_2010, URL_2020]);
    for (const call of calls) {
      expect(call.init?.headers).toMatchObject({
        "User-Agent": BROWSER_USER_AGENT,
        Accept: "application/json",
      });
      expect(call.init?.signal).toBeInstanceOf(AbortSignal);
    }
    const expected: SgsPoint[] = [
      { date: "2010-01-01", value: "8.75" },
      { date: "2010-01-02", value: "8.75" },
      { date: "2019-12-31", value: "4.50" },
      { date: "2020-01-01", value: "4.50" },
      { date: "2026-11-19", value: "15.00" },
    ];
    expect(result).toEqual(expected);
  });
});

describe("fetchSgsSeries (CA4)", () => {
  it("tenta de novo com esperas de 1 s e 2 s e aceita a terceira resposta", async () => {
    const { impl, calls } = fakeFetch([
      response({}, 503),
      response({}, 503),
      response(series2010),
    ]);
    const opts = options({ fetch: impl });
    const result = await fetchSgsSeries(432, "2010-01-01", "2019-12-31", opts);
    expect(calls).toHaveLength(3);
    expect(opts.sleeps).toEqual([1_000, 2_000]);
    expect(result).toHaveLength(3);
  });

  it("desiste depois de três 503 com erro http", async () => {
    const { impl, calls } = fakeFetch([
      response({}, 503),
      response({}, 503),
      response({}, 503),
    ]);
    const opts = options({ fetch: impl });
    const error = await fetchSgsSeries(
      432,
      "2010-01-01",
      "2019-12-31",
      opts,
    ).catch((thrown: unknown) => thrown);
    expect(calls).toHaveLength(3);
    expect(opts.sleeps).toEqual([1_000, 2_000]);
    expect(error).toBeInstanceOf(SgsError);
    expect(error).toMatchObject({ kind: "http", status: 503, series: 432 });
  });
});

describe("fetchSgsSeries (CA5)", () => {
  it("falha de rede nas três tentativas dá erro network", async () => {
    const calls: string[] = [];
    const impl = (async (url: string) => {
      calls.push(url);
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    const opts = options({ fetch: impl });
    const error = await fetchSgsSeries(
      432,
      "2010-01-01",
      "2019-12-31",
      opts,
    ).catch((thrown: unknown) => thrown);
    expect(calls).toHaveLength(3);
    expect(opts.sleeps).toEqual([1_000, 2_000]);
    expect(error).toMatchObject({ kind: "network" });
  });

  it("aborta a tentativa no tempo limite e, na terceira, dá erro timeout", async () => {
    const calls: string[] = [];
    const impl = ((url: string, init?: RequestInit) => {
      calls.push(url);
      return new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(
            new DOMException("The operation was aborted.", "TimeoutError"),
          );
        });
      });
    }) as unknown as typeof fetch;
    const opts = options({ fetch: impl, timeoutMs: 5 });
    const error = await fetchSgsSeries(
      432,
      "2010-01-01",
      "2019-12-31",
      opts,
    ).catch((thrown: unknown) => thrown);
    expect(calls).toHaveLength(3);
    expect(error).toMatchObject({ kind: "timeout" });
  });

  it("tempo esgotado na leitura do corpo é tentativa falha, não erro de esquema", async () => {
    const calls: string[] = [];
    const impl = (async (url: string) => {
      calls.push(url);
      return {
        status: 200,
        ok: true,
        json: async () => {
          throw new DOMException("The operation was aborted.", "TimeoutError");
        },
      } as unknown as Response;
    }) as unknown as typeof fetch;
    const opts = options({ fetch: impl, timeoutMs: 5 });
    const error = await fetchSgsSeries(
      432,
      "2010-01-01",
      "2019-12-31",
      opts,
    ).catch((thrown: unknown) => thrown);
    expect(calls).toHaveLength(3);
    expect(opts.sleeps).toEqual([1_000, 2_000]);
    expect(error).toMatchObject({ kind: "timeout" });
    expect(opts.lines).toHaveLength(3);
    expect(opts.lines[0]).toContain("tipo=timeout");
  });
  it("falha de rede na leitura do corpo também é tentada de novo", async () => {
    const impl = (async () =>
      ({
        status: 200,
        ok: true,
        json: async () => {
          throw new TypeError("terminated");
        },
      }) as unknown as Response) as unknown as typeof fetch;
    const opts = options({ fetch: impl });
    const error = await fetchSgsSeries(
      432,
      "2010-01-01",
      "2019-12-31",
      opts,
    ).catch((thrown: unknown) => thrown);
    expect(opts.sleeps).toEqual([1_000, 2_000]);
    expect(error).toMatchObject({ kind: "network" });
  });
});

describe("fetchSgsSeries (CA6)", () => {
  it("404 é janela sem dados, com uma chamada só", async () => {
    const { impl, calls } = fakeFetch([response(null, 404)]);
    const result = await fetchSgsSeries(
      432,
      "2010-01-01",
      "2019-12-31",
      options({ fetch: impl }),
    );
    expect(result).toEqual([]);
    expect(calls).toHaveLength(1);
  });

  it("400 é erro http, sem nova tentativa, com a linha de log", async () => {
    const { impl, calls } = fakeFetch([response(null, 400)]);
    const opts = options({ fetch: impl });
    const error = await fetchSgsSeries(
      432,
      "2010-01-01",
      "2019-12-31",
      opts,
    ).catch((thrown: unknown) => thrown);
    expect(calls).toHaveLength(1);
    expect(error).toMatchObject({ kind: "http", status: 400 });
    expect(opts.lines).toHaveLength(1);
    expect(opts.lines[0]).toContain("tipo=http");
    expect(opts.lines[0]).toContain("status=400");
    expect(opts.lines[0]).toContain("tentativa=1");
  });
});

describe("fetchSgsSeries (CA7)", () => {
  const invalidBodies: Array<[string, () => Response]> = [
    [
      "corpo que não é JSON",
      () =>
        ({
          status: 200,
          ok: true,
          json: async () => {
            throw new SyntaxError("Unexpected token < in JSON");
          },
        }) as unknown as Response,
    ],
    ["corpo que não é lista", () => response({ data: "01/01/2010" })],
    [
      "data fora do formato",
      () => response([{ data: "2010-01-01", valor: "8.75" }]),
    ],
    [
      "data inexistente no calendário",
      () => response([{ data: "31/02/2020", valor: "8.75" }]),
    ],
    [
      "data fora da janela",
      () => response([{ data: "31/12/2025", valor: "8.75" }]),
    ],
    [
      "data repetida",
      () =>
        response([
          { data: "01/01/2010", valor: "8.75" },
          { data: "01/01/2010", valor: "8.75" },
        ]),
    ],
    [
      "valor não numérico",
      () => response([{ data: "01/01/2010", valor: "8,75" }]),
    ],
  ];

  it.each(invalidBodies)("recusa %s com erro schema", async (_case, body) => {
    const { impl, calls } = fakeFetch([body()]);
    const error = await fetchSgsSeries(
      432,
      "2010-01-01",
      "2019-12-31",
      options({ fetch: impl }),
    ).catch((thrown: unknown) => thrown);
    expect(calls).toHaveLength(1);
    expect(error).toBeInstanceOf(SgsError);
    expect(error).toMatchObject({ kind: "schema" });
  });
});

describe("fetchSgsSeries (CA8)", () => {
  it("falha na segunda janela derruba a consulta inteira", async () => {
    const { impl } = fakeFetch([
      response(series2010),
      response({}, 503),
      response({}, 503),
      response({}, 503),
    ]);
    const error = await fetchSgsSeries(
      432,
      "2010-01-01",
      "2026-11-19",
      options({ fetch: impl }),
    ).catch((thrown: unknown) => thrown);
    expect(error).toMatchObject({ kind: "http", status: 503 });
  });
});

describe("fetchSgsSeries (CA9)", () => {
  it("registra série, janela, tentativa e tipo na falha HTTP, sem valores", async () => {
    const { impl } = fakeFetch([
      response([{ data: "01/01/2010", valor: "98765.43" }], 503),
      response([{ data: "01/01/2010", valor: "98765.43" }], 503),
      response([{ data: "01/01/2010", valor: "98765.43" }], 503),
    ]);
    const opts = options({ fetch: impl });
    await fetchSgsSeries(432, "2010-01-01", "2019-12-31", opts).catch(() => {});
    expect(opts.lines).toHaveLength(3);
    opts.lines.forEach((line, index) => {
      expect(line).toContain("serie=432");
      expect(line).toContain("janela=2010-01-01..2019-12-31");
      expect(line).toContain(`tentativa=${index + 1}`);
      expect(line).toContain("tipo=http");
      expect(line).toContain("status=503");
      expect(line).not.toContain("98765.43");
    });
  });

  it("registra o caminho e o código do problema de esquema, sem o corpo", async () => {
    const { impl } = fakeFetch([
      response([
        { data: "01/01/2010", valor: "8.75" },
        { data: "02/01/2010", valor: "98765.43x" },
      ]),
    ]);
    const opts = options({ fetch: impl });
    await fetchSgsSeries(432, "2010-01-01", "2019-12-31", opts).catch(() => {});
    expect(opts.lines).toHaveLength(1);
    const [line] = opts.lines;
    expect(line).toContain("serie=432");
    expect(line).toContain("janela=2010-01-01..2019-12-31");
    expect(line).toContain("tentativa=1");
    expect(line).toContain("tipo=schema");
    expect(line).toContain("detalhe=1.valor: invalid_format");
    expect(line).not.toContain("98765.43");
  });
});
