import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb, getPool } from "../../../db/client";
import {
  DATA_SOURCES,
  readFreshness,
  recordFailure,
  recordSuccess,
} from "../../../server/market-data/freshness";
import { runFocusJob } from "../../../server/market-data/focus-job";
import { fakeFetch, sgsResponse } from "../../../../test/fake-sgs";
import { recordedFocusResponse } from "../../../../test/fake-olinda";
import { HEALTH_READ_TIMEOUT_MS, handleHealth } from "./handler";

const db = getDb();
const read = () => readFreshness(db);

beforeEach(async () => {
  await db.execute(sql`DELETE FROM source_freshness`);
  await db.execute(sql`DELETE FROM focus_selic`);
});

afterAll(async () => {
  await getPool().end();
});

describe("GET /api/saude", () => {
  it("com a tabela vazia lista as sete fontes como nunca atualizadas (CA15; SPEC-58 CA7)", async () => {
    const response = await handleHealth({ read });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      ok: true,
      fontes: [
        "selic",
        "cdi",
        "ptax",
        "focus",
        "anbima",
        "yahoo",
        "ipca",
        "open_finance",
      ].map((fonte) => ({
        fonte,
        ultimoSucessoEm: null,
        ultimaTentativaEm: null,
        cobreAte: null,
        comErro: false,
      })),
    });
    expect(DATA_SOURCES).toEqual([
      "selic",
      "cdi",
      "ptax",
      "focus",
      "anbima",
      "yahoo",
      "ipca",
      "open_finance",
    ]);
  });

  it("mostra o erro só como comErro e ignora fonte desconhecida (CA16)", async () => {
    await recordSuccess(db, {
      source: "selic",
      at: new Date("2026-11-21T23:00:04.120Z"),
      coversUntil: "2026-11-21",
    });
    await recordFailure(db, {
      source: "selic",
      at: new Date("2026-11-22T23:00:03.900Z"),
      error: "texto-do-erro-marcador",
    });
    await db.execute(
      sql`INSERT INTO source_freshness (source, error) VALUES ('teste', 'x')`,
    );

    const response = await handleHealth({ read });
    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).not.toContain("texto-do-erro-marcador");
    expect(text).not.toContain("teste");
    const body = JSON.parse(text) as {
      ok: boolean;
      fontes: Array<{ fonte: string }>;
    };
    expect(body.ok).toBe(true);
    expect(body.fontes.map((fonte) => fonte.fonte)).toEqual([...DATA_SOURCES]);
    expect(body.fontes[0]).toEqual({
      fonte: "selic",
      ultimoSucessoEm: "2026-11-21T23:00:04.120Z",
      ultimaTentativaEm: "2026-11-22T23:00:03.900Z",
      cobreAte: "2026-11-21",
      comErro: true,
    });
  });

  it("com o banco fora do ar responde 503 banco-indisponivel (CA17)", async () => {
    const lines: string[] = [];
    const response = await handleHealth({
      read: async () => {
        throw new Error("connect ECONNREFUSED segredo-marcador");
      },
      log: (line) => lines.push(line),
    });
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      ok: false,
      erro: {
        codigo: "banco-indisponivel",
        mensagem: "O banco de dados não está respondendo.",
      },
    });
    expect(lines.join("\n")).not.toContain("segredo-marcador");
  });

  it("com o banco sem resposta no prazo responde 503 banco-indisponivel (SPEC-134 CA10)", async () => {
    const lines: string[] = [];
    const started = Date.now();
    const response = await handleHealth({
      read: () => new Promise<never>(() => {}),
      log: (line) => lines.push(line),
      timeoutMs: 50,
    });
    expect(Date.now() - started).toBeLessThan(1_000);
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      ok: false,
      erro: { codigo: "banco-indisponivel" },
    });
    expect(lines).toEqual([
      "saude banco=indisponivel classe=HealthReadTimeout",
    ]);
  });

  it("com o prazo padrão, 12 checagens de 5 s ficam unhealthy em menos de 90 s (SPEC-134 CA10)", () => {
    expect(12 * (5_000 + HEALTH_READ_TIMEOUT_MS)).toBeLessThanOrEqual(75_000);
  });

  it("mostra o frescor do Focus depois do job, com e sem erro (CA18)", async () => {
    const focus = async () => {
      const body = (await (await handleHealth({ read })).json()) as {
        fontes: Array<{
          fonte: string;
          cobreAte: string | null;
          comErro: boolean;
        }>;
      };
      return body.fontes.find((fonte) => fonte.fonte === "focus");
    };
    const job = (now: string, responses: Parameters<typeof fakeFetch>[0]) =>
      runFocusJob({
        db,
        now: new Date(now),
        fetch: fakeFetch(responses).fetch,
        sleep: async () => {},
        log: () => {},
      });

    await job("2026-11-23T13:00:00Z", [recordedFocusResponse()]);
    expect(await focus()).toEqual({
      fonte: "focus",
      ultimoSucessoEm: "2026-11-23T13:00:00.000Z",
      ultimaTentativaEm: "2026-11-23T13:00:00.000Z",
      cobreAte: "2026-11-13",
      comErro: false,
    });

    await job(
      "2026-11-30T13:00:00Z",
      Array.from({ length: 3 }, () => sgsResponse({}, 503)),
    );
    const response = await handleHealth({ read });
    const text = await response.text();
    expect(text).not.toContain("http 503");
    expect(await focus()).toEqual({
      fonte: "focus",
      ultimoSucessoEm: "2026-11-23T13:00:00.000Z",
      ultimaTentativaEm: "2026-11-30T13:00:00.000Z",
      cobreAte: "2026-11-13",
      comErro: true,
    });
  });
});
