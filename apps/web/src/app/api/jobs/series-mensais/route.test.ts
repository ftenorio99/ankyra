import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb, getPool } from "../../../../db/client";
import type { Database } from "../../../../db/client";
import { monthlySourcesFetch } from "../../../../../test/fake-monthly-sources";
import { handleMonthlySeriesJob } from "./handler";

const db = getDb();
const SECRET = "s".repeat(40);
const NOW = new Date("2026-11-22T15:00:00Z");

// Valores reais das respostas gravadas. Não podem aparecer em resposta, log nem `error`.
const SERIES_MARKERS = ["5.3843", "0.66", "152"];

function request(authorization?: string): Request {
  const headers: Record<string, string> = {};
  if (authorization !== undefined) headers.authorization = authorization;
  return new Request("http://localhost/api/jobs/series-mensais", {
    method: "POST",
    headers,
  });
}

function deps(
  fetchImpl: typeof fetch,
  logs: string[] = [],
  env: Record<string, string | undefined> = { JOBS_SECRET: SECRET },
) {
  return {
    env,
    db: () => db,
    now: () => NOW,
    log: (line: string) => logs.push(line),
    fetch: fetchImpl,
    sleep: async () => {},
  };
}

beforeEach(async () => {
  await db.execute(sql`DELETE FROM monthly_returns`);
  await db.execute(sql`DELETE FROM market_indicators`);
  await db.execute(sql`DELETE FROM source_freshness`);
});

afterAll(async () => {
  await getPool().end();
});

describe("POST /api/jobs/series-mensais: autorização (CA17)", () => {
  it("sem segredo configurado responde 503 e não toca o banco nem a rede", async () => {
    const calls: string[] = [];
    for (const env of [
      {},
      { JOBS_SECRET: "" },
      { JOBS_SECRET: "s".repeat(31) },
    ]) {
      const response = await handleMonthlySeriesJob(
        request(`Bearer ${SECRET}`),
        deps(monthlySourcesFetch({ calls }), [], env),
      );
      expect(response.status).toBe(503);
      expect((await response.json()).erro.codigo).toBe("jobs-nao-configurados");
    }
    expect(calls).toEqual([]);
  });

  it("cabeçalho ausente, Basic ou com valor errado responde 401 sem chamar a rede", async () => {
    const calls: string[] = [];
    for (const header of [undefined, `Basic ${SECRET}`, "Bearer errado"]) {
      const response = await handleMonthlySeriesJob(
        request(header),
        deps(monthlySourcesFetch({ calls })),
      );
      expect(response.status).toBe(401);
      expect((await response.json()).erro.codigo).toBe("nao-autorizado");
    }
    expect(calls).toEqual([]);
  });
});

describe("POST /api/jobs/series-mensais: vazamento (CA18)", () => {
  it("resposta, log e coluna error não contêm o segredo nem valores das séries", async () => {
    const logs: string[] = [];
    const response = await handleMonthlySeriesJob(
      request(`Bearer ${SECRET}`),
      deps(
        monthlySourcesFetch({
          fail: (url) =>
            url.includes("bcdata.sgs.3696")
              ? new Response("", { status: 503 })
              : null,
        }),
        logs,
      ),
    );
    const text = await response.text();
    const freshness = await db.execute<{ error: string | null }>(
      sql`SELECT error FROM source_freshness`,
    );
    const errors = freshness.rows.flatMap((row) =>
      row.error ? [row.error] : [],
    );
    const everything = [text, logs.join("\n"), errors.join("\n")].join("\n");

    expect(everything).not.toContain(SECRET);
    for (const marker of SERIES_MARKERS) {
      expect(everything).not.toContain(marker);
    }
    // Erro é código curto: `http 503`, `network`, ... nunca texto livre.
    for (const error of errors) {
      expect(error).toMatch(/^(http \d{3}|network|timeout|schema|unexpected)$/);
    }
    // O log leva só códigos e nomes de classe.
    expect(
      logs.some(
        (line) => line.includes("erro=http 503") || line.includes("erro=http"),
      ),
    ).toBe(true);
  });
});

describe("POST /api/jobs/series-mensais: mapeamento da resposta", () => {
  it("todas as fontes bem → 200 com fim e fontes", async () => {
    const response = await handleMonthlySeriesJob(
      request(`Bearer ${SECRET}`),
      deps(monthlySourcesFetch()),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.fim).toBe("2026-10");
    expect(
      body.fontes.map((source: { fonte: string }) => source.fonte),
    ).toEqual(["cdi", "ptax", "anbima", "yahoo", "ipca"]);
    expect(body.fontes.every((source: { ok: boolean }) => source.ok)).toBe(
      true,
    );
    expect(body.erro).toBeUndefined();
  });

  it("SPEC-58 CA7: ipca é a quinta fonte, com gravadas e cobreAte", async () => {
    const response = await handleMonthlySeriesJob(
      request(`Bearer ${SECRET}`),
      deps(monthlySourcesFetch()),
    );
    const body = await response.json();
    expect(body.fontes[4]).toEqual({
      fonte: "ipca",
      ok: true,
      gravadas: [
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
      ],
      cobreAte: "2026-10-31",
    });
  });

  it("SPEC-58 CA6: falha da SGS no IPCA → 502 fonte-indisponivel, com as outras fontes bem", async () => {
    const response = await handleMonthlySeriesJob(
      request(`Bearer ${SECRET}`),
      deps(
        monthlySourcesFetch({
          fail: (url) =>
            url.includes("bcdata.sgs.13522")
              ? new Response("", { status: 503 })
              : null,
        }),
      ),
    );
    expect(response.status).toBe(502);
    const body = await response.json();
    expect(body.erro.codigo).toBe("fonte-indisponivel");
    expect(body.fontes[4]).toEqual({ fonte: "ipca", ok: false });
    expect(
      body.fontes.slice(0, 4).every((source: { ok: boolean }) => source.ok),
    ).toBe(true);
  });

  it("falha de fonte (PTAX 503) → 502 fonte-indisponivel, com a fonte sem código de erro", async () => {
    const response = await handleMonthlySeriesJob(
      request(`Bearer ${SECRET}`),
      deps(
        monthlySourcesFetch({
          fail: (url) =>
            url.includes("bcdata.sgs.3696")
              ? new Response("", { status: 503 })
              : null,
        }),
      ),
    );
    expect(response.status).toBe(502);
    const body = await response.json();
    expect(body.erro.codigo).toBe("fonte-indisponivel");
    expect(
      body.fontes.find((s: { fonte: string }) => s.fonte === "ptax"),
    ).toEqual({
      fonte: "ptax",
      ok: false,
    });
  });

  it("falha de rede da Anbima → 502 com { fonte: anbima, ok: false }", async () => {
    const response = await handleMonthlySeriesJob(
      request(`Bearer ${SECRET}`),
      deps(
        monthlySourcesFetch({
          fail: (url) =>
            url.includes("ima-sh-down") ? new TypeError("socket") : null,
        }),
      ),
    );
    expect(response.status).toBe(502);
    const body = await response.json();
    expect(
      body.fontes.find((s: { fonte: string }) => s.fonte === "anbima"),
    ).toEqual({
      fonte: "anbima",
      ok: false,
    });
    expect(
      body.fontes.find((s: { fonte: string }) => s.fonte === "cdi").ok,
    ).toBe(true);
  });

  it("nível zero do PTAX é falha de esquema da fonte: 502, não 500", async () => {
    const response = await handleMonthlySeriesJob(
      request(`Bearer ${SECRET}`),
      deps(
        monthlySourcesFetch({
          fail: (url) =>
            url.includes("bcdata.sgs.3696")
              ? new Response(
                  JSON.stringify([{ data: "01/10/2026", valor: "0" }]),
                  {
                    status: 200,
                  },
                )
              : null,
        }),
      ),
    );
    expect(response.status).toBe(502);
    expect((await response.json()).erro.codigo).toBe("fonte-indisponivel");
  });

  it("falha inesperada no banco → 500 erro-interno, com o detalhe fora da resposta", async () => {
    const brokenDb = {
      select: () => {
        throw new Error("detalhe-do-banco");
      },
      insert: () => {
        throw new Error("detalhe-do-banco");
      },
    } as unknown as Database;
    const logs: string[] = [];
    const response = await handleMonthlySeriesJob(request(`Bearer ${SECRET}`), {
      ...deps(monthlySourcesFetch(), logs),
      db: () => brokenDb,
    });
    expect(response.status).toBe(500);
    expect((await response.json()).erro.codigo).toBe("erro-interno");
    expect(logs.join("\n")).not.toContain("detalhe-do-banco");
  });
});
