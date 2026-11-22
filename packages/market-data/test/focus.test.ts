import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  BROWSER_USER_AGENT,
  OlindaError,
  compareMeetings,
  fetchFocusSelic,
  parseMeeting,
  pickFocusOutlook,
  type FocusSelicRow,
  type SgsFetchOptions,
} from "../src";

const recorded: unknown = JSON.parse(
  readFileSync(
    fileURLToPath(
      new URL("./fixtures/olinda-focus-selic.json", import.meta.url),
    ),
    "utf8",
  ),
);

type Call = { url: string; init: RequestInit | undefined };

function response(body: unknown, status = 200): Response {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: async () => body,
  } as unknown as Response;
}

/** `fetch` falso que devolve as respostas na ordem e registra as chamadas. */
function fakeFetch(
  responses: Array<Response | (() => Response | Promise<Response>)>,
) {
  const calls: Call[] = [];
  const impl = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    const next = responses[calls.length - 1];
    if (next === undefined) throw new Error("chamada além das respostas");
    return typeof next === "function" ? next() : next;
  }) as unknown as typeof fetch;
  return { impl, calls };
}

function options(fetchImpl: typeof fetch, extra: SgsFetchOptions = {}) {
  const sleeps: number[] = [];
  const lines: string[] = [];
  return {
    fetch: fetchImpl,
    sleep: async (ms: number) => {
      sleeps.push(ms);
    },
    log: (line: string) => {
      lines.push(line);
    },
    ...extra,
    sleeps,
    lines,
  };
}

function row(Data: string, Reuniao: string, Mediana: unknown) {
  return { Data, Reuniao, Mediana };
}

function surveyRows(meetings: string[]): FocusSelicRow[] {
  return meetings.map((meeting, index) => ({
    surveyDate: "2026-11-13",
    meeting,
    median: `${13 - index * 0.25}`.padEnd(5, "0"),
  }));
}

/** As 16 reuniões de R8/2026 a R7/2028, em ordem. */
const SIXTEEN = [
  "R8/2026",
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `R${n}/2027`),
  ...[1, 2, 3, 4, 5, 6, 7].map((n) => `R${n}/2028`),
];

describe("parseMeeting e compareMeetings (CA2)", () => {
  it("aceita R1/2027 e R8/2026", () => {
    expect(parseMeeting("R1/2027")).toEqual({ number: 1, year: 2027 });
    expect(parseMeeting("R8/2026")).toEqual({ number: 8, year: 2026 });
  });

  it.each(["R0/2026", "R9/2026", "r1/2027", "R1/27", ""])(
    "recusa %j com RangeError",
    (meeting) => {
      expect(() => parseMeeting(meeting)).toThrow(RangeError);
    },
  );

  it("ordena por ano e depois por número, atravessando a virada do ano", () => {
    expect(["R2/2027", "R8/2026", "R1/2027"].sort(compareMeetings)).toEqual([
      "R8/2026",
      "R1/2027",
      "R2/2027",
    ]);
  });
});

describe("fetchFocusSelic — resposta gravada (CA3)", () => {
  it("chama a URL com os cinco parâmetros e devolve só a pesquisa mais recente", async () => {
    const { impl, calls } = fakeFetch([response(recorded)]);
    const survey = await fetchFocusSelic(options(impl));

    expect(calls).toHaveLength(1);
    const url = new URL(calls[0]?.url ?? "");
    expect(`${url.origin}${url.pathname}`).toBe(
      "https://olinda.bcb.gov.br/olinda/servico/Expectativas/versao/v1/odata/ExpectativasMercadoSelic",
    );
    expect(Object.fromEntries(url.searchParams)).toEqual({
      $filter: "baseCalculo eq 0",
      $orderby: "Data desc",
      $top: "40",
      $format: "json",
      $select: "Data,Reuniao,Mediana",
    });
    // O Olinda recusa `+` como espaço: a URL usa `%20`.
    expect(calls[0]?.url).not.toContain("+");
    const headers = new Headers(calls[0]?.init?.headers);
    expect(headers.get("user-agent")).toBe(BROWSER_USER_AGENT);
    expect(headers.get("accept")).toBe("application/json");

    expect(survey.surveyDate).toBe("2026-11-13");
    expect(survey.rows).toHaveLength(16);
    expect(survey.rows.every((r) => r.surveyDate === "2026-11-13")).toBe(true);
    expect(survey.rows.map((r) => r.meeting)).toEqual(SIXTEEN);
    expect(survey.rows[0]).toEqual({
      surveyDate: "2026-11-13",
      meeting: "R8/2026",
      median: "13.7500",
    });
    expect(survey.rows.every((r) => /^\d+\.\d{4}$/.test(r.median))).toBe(true);
  });

  it("formata a mediana com quatro casas (13.75 → 13.7500, 11.125 → 11.1250)", async () => {
    const { impl } = fakeFetch([
      response({
        value: [
          row("2026-11-13", "R8/2026", 13.75),
          row("2026-11-13", "R1/2027", 11.125),
          row("2026-11-12", "R8/2026", 14),
        ],
      }),
    ]);
    const survey = await fetchFocusSelic(options(impl));
    expect(survey).toEqual({
      surveyDate: "2026-11-13",
      rows: [
        { surveyDate: "2026-11-13", meeting: "R8/2026", median: "13.7500" },
        { surveyDate: "2026-11-13", meeting: "R1/2027", median: "11.1250" },
      ],
    });
  });
});

describe("fetchFocusSelic — esquema (CA4)", () => {
  const cases: Array<[string, unknown, string]> = [
    ["corpo sem value", { outro: [] }, "value: invalid_type"],
    ["value vazio", { value: [] }, "value: empty"],
    [
      "Data inexistente",
      { value: [row("2026-02-30", "R8/2026", 13.75)] },
      "value.0.Data",
    ],
    [
      "Reuniao R9/2026",
      { value: [row("2026-11-13", "R9/2026", 13.75)] },
      "value.0.Reuniao",
    ],
    [
      "Mediana em texto",
      { value: [row("2026-11-13", "R8/2026", "13.75")] },
      "value.0.Mediana",
    ],
    [
      "Mediana negativa",
      { value: [row("2026-11-13", "R8/2026", -0.25)] },
      "value.0.Mediana",
    ],
    [
      "Mediana com cinco casas",
      { value: [row("2026-11-13", "R8/2026", 13.12345)] },
      "value.0.Mediana",
    ],
    [
      "reunião repetida na pesquisa mais recente",
      {
        value: [
          row("2026-11-13", "R8/2026", 13.75),
          row("2026-11-13", "R8/2026", 13.5),
        ],
      },
      "1.Reuniao: duplicate",
    ],
  ];

  it.each(cases)("%s → schema, sem nova tentativa", async (_, body, detail) => {
    const { impl, calls } = fakeFetch([response(body), response(recorded)]);
    const opts = options(impl);
    const error = await fetchFocusSelic(opts).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(OlindaError);
    expect(error).toMatchObject({ kind: "schema" });
    expect((error as OlindaError).detail).toContain(detail);
    expect(calls).toHaveLength(1);
    expect(opts.sleeps).toEqual([]);
    expect(opts.lines).toHaveLength(1);
    expect(opts.lines[0]).toContain("tipo=schema");
  });

  it("reunião repetida numa pesquisa anterior não é erro (é descartada)", async () => {
    const { impl } = fakeFetch([
      response({
        value: [
          row("2026-11-13", "R8/2026", 13.75),
          row("2026-11-12", "R8/2026", 13.5),
          row("2026-11-12", "R8/2026", 13.5),
        ],
      }),
    ]);
    const survey = await fetchFocusSelic(options(impl));
    expect(survey.rows).toHaveLength(1);
  });
});

describe("fetchFocusSelic — tentativas (CA5)", () => {
  it("503, 503, 200 → sucesso com esperas de 1000 e 2000 ms", async () => {
    const { impl, calls } = fakeFetch([
      response({}, 503),
      response({}, 503),
      response(recorded),
    ]);
    const opts = options(impl);
    const survey = await fetchFocusSelic(opts);
    expect(survey.rows).toHaveLength(16);
    expect(calls).toHaveLength(3);
    expect(opts.sleeps).toEqual([1_000, 2_000]);
  });

  it("três 503 → http 503 depois de 3 chamadas", async () => {
    const { impl, calls } = fakeFetch([
      response({}, 503),
      response({}, 503),
      response({}, 503),
    ]);
    const error = await fetchFocusSelic(options(impl)).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(OlindaError);
    expect(error).toMatchObject({ kind: "http", status: 503 });
    expect(calls).toHaveLength(3);
  });

  it.each([400, 404])(
    "%i → http com o status depois de 1 chamada",
    async (status) => {
      const { impl, calls } = fakeFetch([
        response({}, status),
        response(recorded),
      ]);
      const opts = options(impl);
      const error = await fetchFocusSelic(opts).catch((e: unknown) => e);
      expect(error).toMatchObject({ kind: "http", status });
      expect(calls).toHaveLength(1);
      expect(opts.sleeps).toEqual([]);
    },
  );

  it("três falhas de rede → network", async () => {
    const fail = () => {
      throw new TypeError("fetch failed");
    };
    const { impl, calls } = fakeFetch([fail, fail, fail]);
    const opts = options(impl);
    const error = await fetchFocusSelic(opts).catch((e: unknown) => e);
    expect(error).toMatchObject({ kind: "network" });
    expect(calls).toHaveLength(3);
    expect(opts.lines.every((line) => line.includes("tipo=network"))).toBe(
      true,
    );
  });

  it("tempo esgotado em todas as tentativas → timeout", async () => {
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
    const opts = options(impl, { timeoutMs: 5 });
    const error = await fetchFocusSelic(opts).catch((e: unknown) => e);
    expect(error).toMatchObject({ kind: "timeout" });
    expect(calls).toHaveLength(3);
    expect(opts.sleeps).toEqual([1_000, 2_000]);
  });

  it("JSON inválido no corpo → schema sem nova tentativa", async () => {
    const broken = {
      status: 200,
      json: async () => {
        throw new SyntaxError("Unexpected token");
      },
    } as unknown as Response;
    const { impl, calls } = fakeFetch([broken, response(recorded)]);
    const error = await fetchFocusSelic(options(impl)).catch((e: unknown) => e);
    expect(error).toMatchObject({
      kind: "schema",
      detail: "corpo: invalid_json",
    });
    expect(calls).toHaveLength(1);
  });
});

describe("fetchFocusSelic — sem vazamento (CA6)", () => {
  it("log e mensagem do erro não trazem medianas nem o corpo", async () => {
    const { impl } = fakeFetch([
      response({
        value: [
          row("2026-11-13", "R8/2026", 4321.9876),
          row("2026-11-13", "R1/2027", "marcador-corpo"),
        ],
      }),
    ]);
    const opts = options(impl);
    const error = (await fetchFocusSelic(opts).catch(
      (e: unknown) => e,
    )) as OlindaError;
    expect(error).toBeInstanceOf(OlindaError);
    const text = [...opts.lines, error.message, error.detail ?? ""].join("\n");
    for (const marker of ["4321", "9876", "marcador-corpo"]) {
      expect(text).not.toContain(marker);
    }
    expect(opts.lines[0]).toMatch(
      /^olinda recurso=ExpectativasMercadoSelic tentativa=1 tipo=schema detalhe=/,
    );
  });

  it("a linha de log de http traz só recurso, tentativa, tipo e status", async () => {
    const { impl } = fakeFetch([response({ segredo: "x" }, 404)]);
    const opts = options(impl);
    await fetchFocusSelic(opts).catch(() => undefined);
    expect(opts.lines).toEqual([
      "olinda recurso=ExpectativasMercadoSelic tentativa=1 tipo=http status=404",
    ]);
  });
});

describe("pickFocusOutlook (CA7)", () => {
  it("16 reuniões fora de ordem → próxima R8/2026 e oitava R7/2027", () => {
    const rows = surveyRows(SIXTEEN);
    const shuffled = [...rows].reverse();
    [shuffled[0], shuffled[7]] = [shuffled[7]!, shuffled[0]!];
    const outlook = pickFocusOutlook(shuffled);
    expect(outlook).toEqual({
      surveyDate: "2026-11-13",
      next: { meeting: "R8/2026", median: rows[0]?.median },
      eighthAhead: { meeting: "R7/2027", median: rows[7]?.median },
    });
  });

  it("exatamente 8 reuniões → a oitava é a última", () => {
    const rows = surveyRows(SIXTEEN.slice(0, 8));
    expect(pickFocusOutlook(rows)?.eighthAhead?.meeting).toBe("R7/2027");
  });

  it("7 reuniões → eighthAhead nulo", () => {
    const outlook = pickFocusOutlook(surveyRows(SIXTEEN.slice(0, 7)));
    expect(outlook?.next.meeting).toBe("R8/2026");
    expect(outlook?.eighthAhead).toBeNull();
  });

  it("lista vazia → null", () => {
    expect(pickFocusOutlook([])).toBeNull();
  });
});
