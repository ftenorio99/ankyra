import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb, getPool } from "../../../../db/client";
import { monthlySourcesFetch } from "../../../../../test/fake-monthly-sources";
import { handleMonthlySeriesJob } from "./handler";

const db = getDb();
const SECRET = "s".repeat(40);
const NOW = new Date("2026-11-22T15:00:00Z");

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
  await db.execute(sql`DELETE FROM source_freshness`);
});

afterAll(async () => {
  await getPool().end();
});

describe("POST /api/jobs/series-mensais: autorização (CA17, CA18)", () => {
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

  it("nem a resposta nem o log contêm o segredo nem valores das séries", async () => {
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
    expect(text).not.toContain(SECRET);
    expect(logs.join("\n")).not.toContain(SECRET);
    expect(text).not.toContain("5.3843");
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
    ).toEqual(["cdi", "ptax", "anbima", "yahoo"]);
    expect(body.fontes.every((source: { ok: boolean }) => source.ok)).toBe(
      true,
    );
    expect(body.erro).toBeUndefined();
  });

  it("falha de fonte → 502 fonte-indisponivel, com a fonte que falhou sem código de erro", async () => {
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

  it("falha inesperada → 500 erro-interno, mesmo com outra fonte em falha de rede", async () => {
    const response = await handleMonthlySeriesJob(
      request(`Bearer ${SECRET}`),
      deps(
        monthlySourcesFetch({
          fail: (url) => {
            if (url.includes("ima-sh-down"))
              return new TypeError("socket") as never;
            if (url.includes("bcdata.sgs.3696")) {
              // Nível zero no PTAX: o núcleo recusa, e a falha é inesperada.
              return new Response(
                JSON.stringify([{ data: "01/10/2026", valor: "0" }]),
                {
                  status: 200,
                },
              );
            }
            return null;
          },
        }),
      ),
    );
    expect(response.status).toBe(500);
    expect((await response.json()).erro.codigo).toBe("erro-interno");
  });
});
