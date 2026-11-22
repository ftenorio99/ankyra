import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb, getPool } from "../../../../db/client";
import {
  olindaResponse,
  recordedFocusResponse,
  recordedFocusRows,
} from "../../../../../test/fake-olinda";
import { fakeFetch, sgsResponse } from "../../../../../test/fake-sgs";
import { handleFocusJob, type FocusJobDeps } from "./handler";

const db = getDb();
const SECRET = "segredo-marcador-0123456789abcdefghij";
const NOW = new Date("2026-11-23T13:00:00Z");

function request(authorization?: string): Request {
  const headers = new Headers();
  if (authorization !== undefined) headers.set("authorization", authorization);
  return new Request("http://localhost/api/jobs/focus", {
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
  const value: FocusJobDeps = {
    env,
    db: () => db,
    now: () => NOW,
    fetch: fake.fetch,
    sleep: async () => {},
    log: (line) => lines.push(line),
  };
  return { deps: value, urls: fake.urls, lines };
}

async function counts() {
  const result = await db.execute<{ freshness: string; focus: string }>(
    sql`SELECT (SELECT count(*) FROM source_freshness)::text AS freshness, (SELECT count(*) FROM focus_selic)::text AS focus`,
  );
  return result.rows[0];
}

beforeEach(async () => {
  await db.execute(sql`DELETE FROM focus_selic`);
  await db.execute(sql`DELETE FROM source_freshness`);
});

afterAll(async () => {
  await getPool().end();
});

describe("POST /api/jobs/focus — segredo não configurado (CA16)", () => {
  for (const [label, env] of [
    ["ausente", {}],
    ["vazio", { JOBS_SECRET: "" }],
    ["com 31 caracteres", { JOBS_SECRET: "s".repeat(31) }],
  ] as const) {
    it(`responde 503 com o segredo ${label}, sem rede nem banco`, async () => {
      const setup = deps(env, [recordedFocusResponse()]);
      const response = await handleFocusJob(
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
      expect(await counts()).toEqual({ freshness: "0", focus: "0" });
    });
  }
});

describe("POST /api/jobs/focus — não autorizado (CA16)", () => {
  for (const [label, header] of [
    ["sem cabeçalho", undefined],
    ["com Basic", `Basic ${SECRET}`],
    ["com um caractere a mais", `Bearer ${SECRET}x`],
    [
      "com outro segredo do mesmo tamanho",
      `Bearer ${"x".repeat(SECRET.length)}`,
    ],
  ] as const) {
    it(`responde 401 ${label}, sem rede nem banco`, async () => {
      const setup = deps({ JOBS_SECRET: SECRET }, [recordedFocusResponse()]);
      const response = await handleFocusJob(request(header), setup.deps);
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({
        erro: { codigo: "nao-autorizado", mensagem: "Acesso negado." },
      });
      expect(setup.urls).toEqual([]);
      expect(await counts()).toEqual({ freshness: "0", focus: "0" });
    });
  }
});

describe("POST /api/jobs/focus — status do job", () => {
  it("200 com o corpo do job na primeira carga (CA8)", async () => {
    const setup = deps({ JOBS_SECRET: SECRET }, [recordedFocusResponse()]);
    const response = await handleFocusJob(
      request(`Bearer ${SECRET}`),
      setup.deps,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      fonte: "focus",
      dataPesquisa: "2026-11-13",
      reunioes: 16,
      cobreAte: "2026-11-13",
      proximaReuniao: { reuniao: "R8/2026", mediana: "13.7500" },
      oitavaReuniao: { reuniao: "R7/2027", mediana: "13.0000" },
    });
  });

  it("200 com oitavaReuniao nula quando a pesquisa tem menos de 8 reuniões", async () => {
    const seven = recordedFocusRows("2026-11-13").filter((row) =>
      [
        "R8/2026",
        "R1/2027",
        "R2/2027",
        "R3/2027",
        "R4/2027",
        "R5/2027",
        "R6/2027",
      ].includes(row.Reuniao),
    );
    const setup = deps({ JOBS_SECRET: SECRET }, [olindaResponse(seven)]);
    const response = await handleFocusJob(
      request(`Bearer ${SECRET}`),
      setup.deps,
    );
    expect(await response.json()).toMatchObject({
      reunioes: 7,
      proximaReuniao: { reuniao: "R8/2026" },
      oitavaReuniao: null,
    });
  });

  it("502 fonte-indisponivel quando o Olinda falha", async () => {
    const setup = deps(
      { JOBS_SECRET: SECRET },
      Array.from({ length: 3 }, () => sgsResponse({}, 503)),
    );
    const response = await handleFocusJob(
      request(`Bearer ${SECRET}`),
      setup.deps,
    );
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({
      erro: {
        codigo: "fonte-indisponivel",
        mensagem:
          "Não foi possível atualizar o Focus agora. O último dado continua valendo.",
      },
    });
  });

  it("500 erro-interno numa falha inesperada, sem vazar a mensagem", async () => {
    const setup = deps({ JOBS_SECRET: SECRET });
    setup.deps.load = async () => {
      throw new Error("detalhe-marcador");
    };
    const response = await handleFocusJob(
      request(`Bearer ${SECRET}`),
      setup.deps,
    );
    expect(response.status).toBe(500);
    const text = await response.text();
    expect(text).not.toContain("detalhe-marcador");
    expect(JSON.parse(text)).toEqual({
      erro: {
        codigo: "erro-interno",
        mensagem: "Erro interno ao atualizar o Focus.",
      },
    });
  });
});

describe("POST /api/jobs/focus — sem vazamento do segredo", () => {
  it("nem resposta, nem log, nem error gravado trazem o segredo ou o cabeçalho", async () => {
    const texts: string[] = [];
    const lines: string[] = [];
    const scenarios: Array<[string, Parameters<typeof fakeFetch>[0]]> = [
      [`Bearer ${SECRET}`, [recordedFocusResponse()]],
      [
        `Bearer ${SECRET}`,
        Array.from({ length: 3 }, () => sgsResponse({}, 503)),
      ],
      [`Bearer ${SECRET}-cabecalho-marcador`, []],
    ];
    for (const [header, responses] of scenarios) {
      const setup = deps({ JOBS_SECRET: SECRET }, responses);
      const response = await handleFocusJob(request(header), setup.deps);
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
    for (const marker of ["segredo-marcador", "cabecalho-marcador", "Bearer"]) {
      expect(all).not.toContain(marker);
    }
  });
});
