import { ASSET_CLASSES, type Competence } from "@ankyra/core";
import { describe, expect, it, vi } from "vitest";
import type { EvolutionDeps } from "./handlers";
import { handleGetEvolution } from "./handlers";

const NOW = new Date("2027-01-10T15:00:00Z");

const rowsOf =
  (months: string[], skip?: string): EvolutionDeps["readReturns"] =>
  async () =>
    months.flatMap((m) =>
      ASSET_CLASSES.filter((c) => `${m}|${c}` !== skip).map((c) => ({
        competence: m as Competence,
        assetClass: c,
        value: 0.01,
      })),
    );

function deps(overrides: Partial<EvolutionDeps> = {}) {
  return {
    getUserId: async () => "user-1",
    readReturns: rowsOf(["2026-11", "2026-12"]),
    readSeries: async () => [
      { date: "2026-01-01", value: 14.5 },
      { date: "2026-10-31", value: 14.5 },
    ],
    readCloses: async () => [],
    now: () => NOW,
    log: vi.fn(),
    ...overrides,
  } satisfies EvolutionDeps;
}

describe("handleGetEvolution", () => {
  it("RF-41: 200 com a janela e as séries, sem cache", async () => {
    const response = await handleGetEvolution(deps());
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const body = await response.json();
    expect(body.through).toBe("2026-12");
    expect(body.points).toHaveLength(3);
  });

  it("sem sessão: 401 nao-autenticado, no-store", async () => {
    const response = await handleGetEvolution(
      deps({ getUserId: async () => null }),
    );
    expect(response.status).toBe(401);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect((await response.json()).erro.codigo).toBe("nao-autenticado");
  });

  it("RN-16: buraco no meio dá 503 serie-incompleta sem citar valores", async () => {
    const response = await handleGetEvolution(
      deps({ readReturns: rowsOf(["2026-11", "2026-12"], "2026-11|IBOV") }),
    );
    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const { erro } = await response.json();
    expect(erro.codigo).toBe("serie-incompleta");
    expect(erro.mensagem).not.toMatch(/2026|IBOV/);
  });

  it("falha do banco: 503 banco-indisponivel e o log só tem a classe do erro", async () => {
    const log = vi.fn();
    const response = await handleGetEvolution(
      deps({
        log,
        readReturns: async () => {
          throw new TypeError("senha=segredo host=db.interno");
        },
      }),
    );
    expect(response.status).toBe(503);
    expect((await response.json()).erro.codigo).toBe("banco-indisponivel");
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0]![0]).toBe(
      "evolucao banco=indisponivel classe=TypeError",
    );
  });

  it("RN-17: lê os fechamentos com o id da sessão e devolve real em cada ponto (CA11)", async () => {
    const readCloses = vi.fn<EvolutionDeps["readCloses"]>(async () => [
      {
        competence: "2026-11",
        valueBeforeCents: 10_000_000,
        contributionCents: 500_000,
      },
      {
        competence: "2026-12",
        valueBeforeCents: 10_605_000,
        contributionCents: 500_000,
      },
      {
        competence: "2027-01",
        valueBeforeCents: 11_200_000,
        contributionCents: 0,
      },
    ]);
    const response = await handleGetEvolution(
      deps({ getUserId: async () => "user-da-sessao", readCloses }),
    );
    expect(response.status).toBe(200);
    expect(readCloses).toHaveBeenCalledTimes(1);
    expect(readCloses).toHaveBeenCalledWith("user-da-sessao", "2026-11");
    const body = await response.json();
    expect(body.points[0].real).toBe(100);
    expect(Math.abs(body.points[1].real - 101.05)).toBeLessThan(1e-9);
    expect(Math.abs(body.points[2].real - 101.95520980669495)).toBeLessThan(
      1e-9,
    );
  });

  it("CA11: sem sessão, 401 sem ler os fechamentos", async () => {
    const readCloses = vi.fn<EvolutionDeps["readCloses"]>(async () => []);
    const response = await handleGetEvolution(
      deps({ getUserId: async () => null, readCloses }),
    );
    expect(response.status).toBe(401);
    expect((await response.json()).erro.codigo).toBe("nao-autenticado");
    expect(readCloses).not.toHaveBeenCalled();
  });

  it("CA12: falha ao ler os fechamentos dá 503 banco-indisponivel e o log só tem a classe do erro", async () => {
    const log = vi.fn();
    const response = await handleGetEvolution(
      deps({
        log,
        getUserId: async () => "user-da-sessao",
        readCloses: async () => {
          throw new RangeError("user-da-sessao 2026-11 10000000");
        },
      }),
    );
    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect((await response.json()).erro.codigo).toBe("banco-indisponivel");
    expect(log).toHaveBeenCalledTimes(1);
    const line = log.mock.calls[0]![0] as string;
    expect(line).toBe("evolucao banco=indisponivel classe=RangeError");
    expect(line).not.toMatch(/user-da-sessao|2026|10000000/);
  });
});
