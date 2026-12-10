import type { SelicSeries } from "@ankyra/core";
import { describe, expect, it } from "vitest";
import { fakeMonthCloseRepository } from "../../../test/fake-month-close-repository";
import { fakePositionsRepository } from "../../../test/fake-positions-repository";
import { type PlanDeps, handleSimulatePlan } from "./handlers";
import { DEFAULT_PLAN_PREFERENCE_VALUES } from "./preferences";

const USER = "user-a";
const NOW = new Date("2026-11-23T15:00:00Z");
const SERIES: SelicSeries = [{ date: "2026-10-31", value: 14.5 }];

function row(overrides = {}) {
  return {
    userId: USER,
    id: "11111111-1111-4111-8111-111111111111",
    code: "BOVA11",
    description: "",
    assetClass: "IBOV" as const,
    mapping: "automatic" as const,
    valueCents: 100_000,
    averagePriceCents: null,
    quantity: null,
    quantitySource: null,
    averagePriceSource: null,
    origin: "manual" as const,
    updatedAt: new Date("2026-11-20T15:00:00Z"),
    ...overrides,
  };
}

function setup(overrides: Partial<PlanDeps> = {}, rows = [row()]) {
  const lines: string[] = [];
  const deps: PlanDeps = {
    getUserId: async () => USER,
    positions: fakePositionsRepository(rows).repository,
    readSeries: async () => SERIES,
    readPreferences: async () => ({ ...DEFAULT_PLAN_PREFERENCE_VALUES }),
    monthCloses: fakeMonthCloseRepository().repository,
    now: () => NOW,
    log: (line) => lines.push(line),
    ...overrides,
  };
  return { deps, lines };
}

function post(body: unknown, raw = false) {
  return new Request("http://localhost/api/plano/simular", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: raw ? String(body) : JSON.stringify(body),
  });
}

describe("POST /api/plano/simular", () => {
  it("responde 200 com a simulação e sem cache", async () => {
    const { deps } = setup();
    const response = await handleSimulatePlan(
      post({ contributionCents: 500_000 }),
      deps,
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const body = await response.json();
    expect(body).toMatchObject({
      competence: "2026-11",
      planType: "contribution",
      contributionCents: 500_000,
      estimatedTaxCents: null,
    });
  });

  it("RN-23: sem posições responde 409 com no-positions primeiro", async () => {
    const { deps } = setup({}, []);
    const response = await handleSimulatePlan(
      post({ contributionCents: 1 }),
      deps,
    );
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      erro: {
        codigo: "plano-bloqueado",
        mensagem: "O plano não pode ser calculado agora.",
        bloqueios: ["no-positions"],
      },
    });
  });

  it("RN-23: Selic sem cobrir o último dia de fim responde 409; cobrindo exatamente, 200", async () => {
    const stale = setup({
      readSeries: async () => [{ date: "2026-10-30", value: 14.5 }],
    });
    const blocked = await handleSimulatePlan(
      post({ contributionCents: 1 }),
      stale.deps,
    );
    expect(blocked.status).toBe(409);
    expect((await blocked.json()).erro.bloqueios).toEqual(["stale-selic"]);

    const exact = await handleSimulatePlan(
      post({ contributionCents: 1 }),
      setup().deps,
    );
    expect(exact.status).toBe(200);
  });

  it("responde 401 sem sessão", async () => {
    const { deps } = setup({ getUserId: async () => null });
    const response = await handleSimulatePlan(
      post({ contributionCents: 1 }),
      deps,
    );
    expect(response.status).toBe(401);
    expect((await response.json()).erro.codigo).toBe("nao-autenticado");
  });

  it("responde 400 para corpo que não é JSON", async () => {
    const response = await handleSimulatePlan(post("{não", true), setup().deps);
    expect(response.status).toBe(400);
    expect((await response.json()).erro.codigo).toBe("json-invalido");
  });

  it.each([
    [{ contributionCents: -1 }],
    [{ contributionCents: 10.5 }],
    [{ contributionCents: 99_999_999_999_999 + 1 }],
    [{ contributionCents: "500" }],
    [{}],
    [{ contributionCents: 1, mode: "tudo" }],
  ])("responde 422 para o corpo %j", async (body) => {
    const response = await handleSimulatePlan(post(body), setup().deps);
    expect(response.status).toBe(422);
    expect((await response.json()).erro.codigo).toBe("dados-invalidos");
  });

  it("responde 422 quando o núcleo recusa a soma, sem repetir o valor nem logar", async () => {
    // 100 posições de R$ 999.999.999.999,99 passam de Number.MAX_SAFE_INTEGER em centavos.
    const rows = Array.from({ length: 100 }, (_, index) =>
      row({
        id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
        code: `BOVA${index}`,
        valueCents: 99_999_999_999_999,
      }),
    );
    const { deps, lines } = setup({}, rows);
    const response = await handleSimulatePlan(
      post({ contributionCents: 424_242 }),
      deps,
    );
    expect(response.status).toBe(422);
    const text = JSON.stringify(await response.json());
    expect(text).not.toContain("424242");
    expect(lines).toEqual([]);
  });

  it("responde 503 com o banco fora, sem valores no log", async () => {
    const { deps, lines } = setup({
      readSeries: async () => {
        throw new Error("falha com 123456789 no valor");
      },
    });
    const response = await handleSimulatePlan(
      post({ contributionCents: 123_456_789 }),
      deps,
    );
    expect(response.status).toBe(503);
    const text = JSON.stringify(await response.json());
    expect(text).not.toContain("123456789");
    expect(lines).toEqual(["plano banco=indisponivel classe=Error"]);
  });

  it("aporte zero responde 200 sem ordens executáveis", async () => {
    const response = await handleSimulatePlan(
      post({ contributionCents: 0 }),
      setup().deps,
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(
      body.orders.every(
        (o: { executableCents: number }) => o.executableCents === 0,
      ),
    ).toBe(true);
  });
});
