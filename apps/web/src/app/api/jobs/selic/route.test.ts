import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb, getPool } from "../../../../db/client";
import {
  fakeFetch,
  recordedSelicResponses,
  sgsResponse,
} from "../../../../../test/fake-sgs";
import { handleSelicJob, type SelicJobDeps } from "./handler";

const db = getDb();
const SECRET = "segredo-marcador-0123456789abcdefghij";
const NOW = new Date("2026-11-23T02:30:00Z");

function request(authorization?: string): Request {
  const headers = new Headers();
  if (authorization !== undefined) headers.set("authorization", authorization);
  return new Request("http://localhost/api/jobs/selic", {
    method: "POST",
    headers,
  });
}

function deps(
  env: Record<string, string | undefined>,
  responses: Parameters<typeof fakeFetch>[0] = [],
) {
  const fake = fakeFetch(responses);
  const lines: string[] = [];
  const value: SelicJobDeps = {
    env,
    db: () => db,
    now: () => NOW,
    fetch: fake.fetch,
    sleep: async () => {},
    log: (line) => lines.push(line),
  };
  return { deps: value, urls: fake.urls, lines };
}

async function freshnessCount(): Promise<string | undefined> {
  const result = await db.execute<{ total: string }>(
    sql`SELECT count(*)::text AS total FROM source_freshness`,
  );
  return result.rows[0]?.total;
}

beforeEach(async () => {
  await db.execute(sql`DELETE FROM selic_target`);
  await db.execute(sql`DELETE FROM source_freshness`);
});

afterAll(async () => {
  await getPool().end();
});

describe("POST /api/jobs/selic — segredo não configurado (CA2)", () => {
  for (const [label, env] of [
    ["ausente", {}],
    ["vazio", { JOBS_SECRET: "" }],
    ["com 31 caracteres", { JOBS_SECRET: "s".repeat(31) }],
  ] as const) {
    it(`responde 503 com o segredo ${label}, sem rede nem banco`, async () => {
      const setup = deps(env, recordedSelicResponses());
      const response = await handleSelicJob(
        request(`Bearer ${"s".repeat(31)}`),
        setup.deps,
      );
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({
        erro: {
          codigo: "jobs-nao-configurados",
          mensagem: "Os jobs não estão configurados neste servidor.",
        },
      });
      expect(setup.urls).toEqual([]);
      expect(await freshnessCount()).toBe("0");
    });
  }
});

describe("POST /api/jobs/selic — não autorizado (CA3)", () => {
  for (const [label, header] of [
    ["sem cabeçalho", undefined],
    ["com Basic", `Basic ${SECRET}`],
    ["com Bearer sem valor", "Bearer "],
    ["com um caractere a mais", `Bearer ${SECRET}x`],
    [
      "com outro segredo do mesmo tamanho",
      `Bearer ${"x".repeat(SECRET.length)}`,
    ],
  ] as const) {
    it(`responde 401 ${label}, sem rede nem banco`, async () => {
      const setup = deps({ JOBS_SECRET: SECRET }, recordedSelicResponses());
      const response = await handleSelicJob(request(header), setup.deps);
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({
        erro: { codigo: "nao-autorizado", mensagem: "Acesso negado." },
      });
      expect(setup.urls).toEqual([]);
      expect(await freshnessCount()).toBe("0");
    });
  }
});

describe("POST /api/jobs/selic — status do job", () => {
  it("200 com o corpo do job na carga inicial", async () => {
    const setup = deps({ JOBS_SECRET: SECRET }, recordedSelicResponses());
    const response = await handleSelicJob(
      request(`Bearer ${SECRET}`),
      setup.deps,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      fonte: "selic",
      pontos: 5,
      cobreAte: "2026-11-19",
      cargaInicial: true,
      mudanca: null,
    });
  });

  it("200 com a mudança em português no corpo (RN-21)", async () => {
    await db.execute(
      sql`INSERT INTO selic_target (date, value) VALUES ('2026-11-05', 15.00)`,
    );
    const setup = deps({ JOBS_SECRET: SECRET }, [
      sgsResponse([]),
      sgsResponse([{ data: "06/11/2026", valor: "14.75" }]),
    ]);
    const response = await handleSelicJob(
      request(`Bearer ${SECRET}`),
      setup.deps,
    );
    expect(await response.json()).toMatchObject({
      cargaInicial: false,
      mudanca: {
        data: "2026-11-06",
        valorAnterior: "15.00",
        valorNovo: "14.75",
      },
    });
  });

  it("502 fonte-indisponivel quando o SGS falha", async () => {
    const setup = deps(
      { JOBS_SECRET: SECRET },
      Array.from({ length: 3 }, () => sgsResponse({}, 503)),
    );
    const response = await handleSelicJob(
      request(`Bearer ${SECRET}`),
      setup.deps,
    );
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({
      erro: {
        codigo: "fonte-indisponivel",
        mensagem:
          "Não foi possível atualizar a Selic agora. O último dado continua valendo.",
      },
    });
  });

  it("500 erro-interno numa falha inesperada", async () => {
    const setup = deps({ JOBS_SECRET: SECRET });
    setup.deps.load = async () => {
      throw new Error("detalhe-marcador");
    };
    const response = await handleSelicJob(
      request(`Bearer ${SECRET}`),
      setup.deps,
    );
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      erro: {
        codigo: "erro-interno",
        mensagem: "Erro interno ao atualizar a Selic.",
      },
    });
  });
});

describe("POST /api/jobs/selic — sem vazamento do segredo (CA14)", () => {
  it("nem resposta, nem log, nem error gravado trazem o segredo ou o cabeçalho", async () => {
    const texts: string[] = [];
    const lines: string[] = [];
    const scenarios: Array<[string, Parameters<typeof fakeFetch>[0]]> = [
      [`Bearer ${SECRET}`, recordedSelicResponses()],
      [
        `Bearer ${SECRET}`,
        Array.from({ length: 3 }, () => sgsResponse({}, 503)),
      ],
      [`Bearer ${SECRET}-cabecalho-marcador`, []],
      [`Basic ${SECRET}`, []],
    ];
    for (const [header, responses] of scenarios) {
      const setup = deps({ JOBS_SECRET: SECRET }, responses);
      const response = await handleSelicJob(request(header), setup.deps);
      texts.push(await response.text());
      lines.push(...setup.lines);
    }
    const stored = await db.execute<{ error: string | null }>(
      sql`SELECT error FROM source_freshness`,
    );
    const all = [
      ...texts,
      ...lines,
      ...stored.rows.map((row) => row.error ?? ""),
    ].join("\n");
    for (const marker of [
      "segredo-marcador",
      "cabecalho-marcador",
      "Bearer",
      "Basic",
    ]) {
      expect(all).not.toContain(marker);
    }
  });
});
