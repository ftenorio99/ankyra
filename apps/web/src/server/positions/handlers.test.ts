import { describe, expect, it } from "vitest";
import { fakePositionsRepository } from "../../../test/fake-positions-repository";
import {
  type PositionsDeps,
  handleDeletePosition,
  handleListPositions,
  handlePatchPosition,
  handleReplacePositions,
} from "./handlers";
import type { PositionRow, PositionsRepository } from "./repository";

const USER = "user-a";
const OTHER = "user-b";
const NOW = new Date("2026-11-22T15:00:00Z");
const BEFORE = new Date("2026-11-01T12:00:00Z");
const ID_BOVA = "11111111-1111-4111-8111-111111111111";
const ID_LCI = "22222222-2222-4222-8222-222222222222";
const ID_OTHER = "33333333-3333-4333-8333-333333333333";
const ID_MISSING = "44444444-4444-4444-8444-444444444444";

function row(overrides: Partial<PositionRow> & { userId?: string }) {
  return {
    userId: USER,
    id: ID_BOVA,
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
    updatedAt: BEFORE,
    ...overrides,
  };
}

function setup(
  initial = [
    row({}),
    row({
      id: ID_LCI,
      code: "lci Banco X",
      assetClass: "CDI",
      valueCents: 300_000,
      origin: "csv",
    }),
    row({ id: ID_OTHER, userId: OTHER, code: "AAAA11" }),
  ],
  overrides: Partial<PositionsDeps> = {},
) {
  const fake = fakePositionsRepository(initial);
  const lines: string[] = [];
  const deps: PositionsDeps = {
    getUserId: async () => USER,
    repository: fake.repository,
    now: () => NOW,
    log: (line) => lines.push(line),
    ...overrides,
  };
  return { ...fake, deps, lines };
}

const put = (body: unknown) =>
  new Request("http://localhost/api/posicoes", {
    method: "PUT",
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const patch = (body: unknown) =>
  new Request("http://localhost/api/posicoes/x", {
    method: "PATCH",
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

type Body = {
  positions: Array<Record<string, unknown>>;
  updatedAt: string | null;
};

describe("GET /api/posicoes (CA5)", () => {
  it("devolve só as do usuário, ordenadas por código sem caixa, com o maior updatedAt", async () => {
    const { deps } = setup([
      row({
        id: ID_LCI,
        code: "lci Banco X",
        updatedAt: NOW,
        assetClass: "CDI",
      }),
      row({}),
      row({ id: ID_OTHER, userId: OTHER, code: "AAAA11" }),
    ]);
    const response = await handleListPositions(deps);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = (await response.json()) as Body;
    expect(body.positions.map((p) => p.code)).toEqual([
      "BOVA11",
      "lci Banco X",
    ]);
    expect(body.updatedAt).toBe(NOW.toISOString());
    expect(body.positions[0]).toEqual({
      id: ID_BOVA,
      code: "BOVA11",
      description: "",
      assetClass: "IBOV",
      mapping: "automatic",
      valueCents: 100_000,
      averagePriceCents: null,
      averagePriceSource: null,
      quantity: null,
      quantitySource: null,
      origin: "manual",
      updatedAt: BEFORE.toISOString(),
    });
  });

  it("sem posição devolve lista vazia e updatedAt nulo", async () => {
    const { deps } = setup([]);
    expect(await (await handleListPositions(deps)).json()).toEqual({
      positions: [],
      updatedAt: null,
    });
  });
});

describe("PUT /api/posicoes", () => {
  it("CA6: insere o novo, atualiza o existente mantendo id e origin e apaga o ausente", async () => {
    const { deps, rows } = setup();
    const response = await handleReplacePositions(
      put({
        positions: [
          {
            id: ID_LCI,
            code: "LCI Banco X",
            valueCents: 350_000,
            mapping: "automatic",
          },
          {
            code: "WRLD11",
            description: "Mundo",
            valueCents: 50_000,
            averagePriceCents: 1_234,
            mapping: "automatic",
          },
        ],
      }),
      deps,
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as Body;
    expect(body.positions).toHaveLength(2);
    expect(body.positions[0]).toMatchObject({
      id: ID_LCI,
      code: "LCI Banco X",
      valueCents: 350_000,
      origin: "csv",
      assetClass: "CDI",
      mapping: "automatic",
    });
    expect(body.positions[1]).toMatchObject({
      code: "WRLD11",
      description: "Mundo",
      origin: "manual",
      assetClass: "GLOBAL",
      averagePriceCents: 1_234,
    });
    expect(rows().some((r) => r.id === ID_BOVA)).toBe(false);
    // A posição de outro usuário não é tocada.
    expect(rows().some((r) => r.id === ID_OTHER)).toBe(true);
  });

  it("CA4 RN-13: troca de código recalcula automatic e mantém manual", async () => {
    const { deps } = setup([
      row({}),
      row({ id: ID_LCI, code: "HGLG11", assetClass: "CDI", mapping: "manual" }),
      row({
        id: ID_MISSING,
        code: "KNRI11",
        assetClass: null,
        mapping: "manual",
      }),
    ]);
    const body = (await (
      await handleReplacePositions(
        put({
          positions: [
            {
              id: ID_BOVA,
              code: "XPTO11",
              valueCents: 1,
              mapping: "automatic",
            },
            {
              id: ID_LCI,
              code: "XPTO12",
              valueCents: 1,
              mapping: "manual",
              assetClass: "CDI",
            },
            {
              id: ID_MISSING,
              code: "XPTO13",
              valueCents: 1,
              mapping: "manual",
              assetClass: null,
            },
          ],
        }),
        deps,
      )
    ).json()) as Body;
    const byId = Object.fromEntries(body.positions.map((p) => [p.id, p]));
    expect(byId[ID_BOVA]).toMatchObject({
      assetClass: null,
      mapping: "pending",
    });
    expect(byId[ID_LCI]).toMatchObject({
      assetClass: "CDI",
      mapping: "manual",
    });
    expect(byId[ID_MISSING]).toMatchObject({
      assetClass: null,
      mapping: "manual",
    });
  });

  it("RN-13: o servidor não aceita classe mandada com automatic", async () => {
    const { deps } = setup([]);
    const body = (await (
      await handleReplacePositions(
        put({
          positions: [
            {
              code: "CDB Banco Y",
              valueCents: 1,
              mapping: "automatic",
              assetClass: "CDI",
            },
          ],
        }),
        deps,
      )
    ).json()) as Body;
    expect(body.positions[0]).toMatchObject({
      assetClass: null,
      mapping: "pending",
    });
  });

  it.each<[string, unknown, string, Array<{ indice: number; campo: string }>]>([
    [
      "código vazio",
      [{ code: "  ", valueCents: 1, mapping: "automatic" }],
      "dados-invalidos",
      [{ indice: 0, campo: "code" }],
    ],
    [
      "valor negativo",
      [{ code: "BOVA11", valueCents: -1, mapping: "automatic" }],
      "dados-invalidos",
      [{ indice: 0, campo: "valueCents" }],
    ],
    [
      "valor com três casas",
      [{ code: "BOVA11", valueCents: 10.555, mapping: "automatic" }],
      "dados-invalidos",
      [{ indice: 0, campo: "valueCents" }],
    ],
    [
      "classe inexistente",
      [{ code: "BOVA11", valueCents: 1, mapping: "manual", assetClass: "FII" }],
      "dados-invalidos",
      [{ indice: 0, campo: "assetClass" }],
    ],
    [
      "mapeamento desconhecido",
      [{ code: "BOVA11", valueCents: 1, mapping: "pending" }],
      "dados-invalidos",
      [{ indice: 0, campo: "mapping" }],
    ],
    [
      "id de outro usuário",
      [{ id: ID_OTHER, code: "BOVA11", valueCents: 1, mapping: "automatic" }],
      "posicao-inexistente",
      [{ indice: 0, campo: "id" }],
    ],
    [
      "id inexistente",
      [
        { code: "IRFM11", valueCents: 1, mapping: "automatic" },
        { id: ID_MISSING, code: "BOVA11", valueCents: 1, mapping: "automatic" },
      ],
      "posicao-inexistente",
      [{ indice: 1, campo: "id" }],
    ],
  ])(
    "CA7: %s responde 422 e não altera nada",
    async (_, positions, codigo, campos) => {
      const { deps, rows } = setup();
      const before = JSON.stringify(rows());
      const response = await handleReplacePositions(put({ positions }), deps);
      expect(response.status).toBe(422);
      const body = (await response.json()) as { erro: Record<string, unknown> };
      expect(body.erro.codigo).toBe(codigo);
      expect(body.erro.campos).toEqual(campos);
      expect(JSON.stringify(rows())).toBe(before);
    },
  );

  it("CA7: 201 itens responde 422 dados-invalidos", async () => {
    const { deps, calls } = setup();
    const positions = Array.from({ length: 201 }, (_, i) => ({
      code: `X${i}`,
      valueCents: 1,
      mapping: "automatic",
    }));
    const response = await handleReplacePositions(put({ positions }), deps);
    expect(response.status).toBe(422);
    expect(
      ((await response.json()) as { erro: { codigo: string } }).erro.codigo,
    ).toBe("dados-invalidos");
    expect(calls).not.toContain("replace");
  });

  it("id repetido, mesmo com caixa diferente, responde id-duplicado e não substitui nada", async () => {
    const { deps, calls } = setup([]);
    const response = await handleReplacePositions(
      put({
        positions: [
          {
            id: "11111111-1111-4111-8111-111111111111",
            code: "BOVA11",
            valueCents: 1,
            mapping: "automatic",
          },
          {
            id: "11111111-1111-4111-8111-111111111111".toUpperCase(),
            code: "IVVB11",
            valueCents: 2,
            mapping: "automatic",
          },
        ],
      }),
      deps,
    );
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({
      erro: {
        codigo: "id-duplicado",
        mensagem: "Há ids repetidos na lista de posições.",
        campos: [
          { indice: 0, campo: "id" },
          { indice: 1, campo: "id" },
        ],
      },
    });
    expect(calls).not.toContain("replace");
  });

  it("CA8: código repetido sem caixa e com espaços responde codigo-duplicado", async () => {
    const { deps, calls } = setup([]);
    const response = await handleReplacePositions(
      put({
        positions: [
          { code: "BOVA11", valueCents: 1, mapping: "automatic" },
          { code: " bova11 ", valueCents: 2, mapping: "automatic" },
        ],
      }),
      deps,
    );
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({
      erro: {
        codigo: "codigo-duplicado",
        mensagem: "Há códigos repetidos na lista de posições.",
        campos: [
          { indice: 0, campo: "code" },
          { indice: 1, campo: "code" },
        ],
      },
    });
    expect(calls).not.toContain("replace");
  });

  it("CA8: códigos diferentes da mesma classe são aceitos", async () => {
    const { deps } = setup([]);
    const response = await handleReplacePositions(
      put({
        positions: [
          { code: "BOVA11", valueCents: 1, mapping: "automatic" },
          { code: "IBOB11", valueCents: 2, mapping: "automatic" },
        ],
      }),
      deps,
    );
    expect(response.status).toBe(200);
  });

  it("CA9: PUT [] apaga todas as posições do usuário", async () => {
    const { deps, rows } = setup();
    const response = await handleReplacePositions(put({ positions: [] }), deps);
    expect(await response.json()).toEqual({ positions: [], updatedAt: null });
    expect(rows().map((r) => r.userId)).toEqual([OTHER]);
  });

  it("grava o código sem espaços nas pontas", async () => {
    const { deps } = setup([]);
    const body = (await (
      await handleReplacePositions(
        put({
          positions: [
            { code: "  LCI  Banco Z ", valueCents: 1, mapping: "automatic" },
          ],
        }),
        deps,
      )
    ).json()) as Body;
    expect(body.positions[0]).toMatchObject({
      code: "LCI  Banco Z",
      assetClass: "CDI",
    });
  });
});

describe("updatedAt (CA10, RN-14)", () => {
  it("RN-14: o PUT grava o instante do relógio em todas as posições, inclusive as sem mudança", async () => {
    const { deps, rows } = setup();
    await handleReplacePositions(
      put({
        positions: [
          {
            id: ID_BOVA,
            code: "BOVA11",
            valueCents: 100_000,
            mapping: "automatic",
          },
          {
            id: ID_LCI,
            code: "lci Banco X",
            valueCents: 300_000,
            mapping: "automatic",
          },
        ],
      }),
      deps,
    );
    for (const r of rows().filter((r) => r.userId === USER)) {
      expect(r.updatedAt.toISOString()).toBe("2026-11-22T15:00:00.000Z");
    }
  });

  it("RN-14: o PATCH só de classe grava o instante só na posição alterada", async () => {
    const { deps, rows } = setup();
    await handlePatchPosition(
      patch({ mapping: "manual", assetClass: "CDI" }),
      ID_BOVA,
      deps,
    );
    const byId = Object.fromEntries(rows().map((r) => [r.id, r]));
    expect(byId[ID_BOVA]?.updatedAt).toEqual(NOW);
    expect(byId[ID_LCI]?.updatedAt).toEqual(BEFORE);
  });

  it("RN-14: o DELETE não muda o updatedAt das outras", async () => {
    const { deps, rows } = setup();
    await handleDeletePosition(ID_BOVA, deps);
    expect(rows().find((r) => r.id === ID_LCI)?.updatedAt).toEqual(BEFORE);
  });
});

describe("PATCH /api/posicoes/:id (CA11)", () => {
  it("altera valor e preço médio, inclusive para null", async () => {
    const { deps } = setup([row({ averagePriceCents: 500 })]);
    let response = await handlePatchPosition(
      patch({ valueCents: 7_000, averagePriceCents: 900 }),
      ID_BOVA,
      deps,
    );
    expect(response.status).toBe(200);
    expect(
      ((await response.json()) as { position: unknown }).position,
    ).toMatchObject({
      id: ID_BOVA,
      valueCents: 7_000,
      averagePriceCents: 900,
      assetClass: "IBOV",
      mapping: "automatic",
      updatedAt: NOW.toISOString(),
    });
    response = await handlePatchPosition(
      patch({ averagePriceCents: null }),
      ID_BOVA,
      deps,
    );
    expect(
      ((await response.json()) as { position: unknown }).position,
    ).toMatchObject({
      averagePriceCents: null,
      quantity: null,
      valueCents: 7_000,
    });
  });

  it("RN-13: a escolha de classe é resolvida pelo código gravado", async () => {
    const { deps } = setup([row({ assetClass: null, mapping: "manual" })]);
    let body = (await (
      await handlePatchPosition(patch({ mapping: "automatic" }), ID_BOVA, deps)
    ).json()) as { position: unknown };
    expect(body.position).toMatchObject({
      assetClass: "IBOV",
      mapping: "automatic",
    });
    body = (await (
      await handlePatchPosition(
        patch({ mapping: "manual", assetClass: null }),
        ID_BOVA,
        deps,
      )
    ).json()) as { position: unknown };
    expect(body.position).toMatchObject({
      assetClass: null,
      mapping: "manual",
    });
  });

  it.each([
    ["sem nenhum campo", {}],
    ["manual sem classe", { mapping: "manual" }],
    ["classe sem mapeamento", { assetClass: "CDI" }],
    ["valor negativo", { valueCents: -1 }],
    ["troca de código", { code: "IRFM11" }],
  ])("%s responde 422 dados-invalidos", async (_, body) => {
    const { deps, calls } = setup();
    const response = await handlePatchPosition(patch(body), ID_BOVA, deps);
    expect(response.status).toBe(422);
    expect(
      ((await response.json()) as { erro: { codigo: string } }).erro.codigo,
    ).toBe("dados-invalidos");
    expect(calls).not.toContain("update");
  });

  it.each([
    ["inexistente", ID_MISSING],
    ["de outro usuário", ID_OTHER],
    ["fora do formato UUID", "nao-e-uuid"],
  ])("id %s responde 404 posicao-inexistente", async (_, id) => {
    const { deps, rows } = setup();
    const before = JSON.stringify(rows());
    const response = await handlePatchPosition(
      patch({ valueCents: 1 }),
      id,
      deps,
    );
    expect(response.status).toBe(404);
    expect(
      ((await response.json()) as { erro: { codigo: string } }).erro.codigo,
    ).toBe("posicao-inexistente");
    expect(JSON.stringify(rows())).toBe(before);
  });
});

describe("DELETE /api/posicoes/:id (CA12)", () => {
  it("apaga a posição e responde 204", async () => {
    const { deps, rows } = setup();
    const response = await handleDeletePosition(ID_BOVA, deps);
    expect(response.status).toBe(204);
    expect(await response.text()).toBe("");
    expect(rows().some((r) => r.id === ID_BOVA)).toBe(false);
  });

  it.each([
    ["inexistente", ID_MISSING],
    ["de outro usuário", ID_OTHER],
    ["fora do formato UUID", "123"],
  ])("id %s responde 404", async (_, id) => {
    const { deps, rows } = setup();
    const response = await handleDeletePosition(id, deps);
    expect(response.status).toBe(404);
    expect(
      ((await response.json()) as { erro: { codigo: string } }).erro.codigo,
    ).toBe("posicao-inexistente");
    expect(rows()).toHaveLength(3);
  });
});

describe("erros comuns (CA13)", () => {
  const MARKER_CODE = "MARCADOR-SECRETO-77";
  const MARKER_VALUE = 98_765_432;
  const MARKER_TEXT = ["987654", "987.654", MARKER_CODE.toLowerCase()];

  function expectClean(text: string) {
    for (const marker of MARKER_TEXT) {
      expect(text.toLowerCase()).not.toContain(marker.toLowerCase());
    }
  }

  const calls = [
    ["GET", (deps: PositionsDeps) => handleListPositions(deps)],
    [
      "PUT",
      (deps: PositionsDeps) =>
        handleReplacePositions(put({ positions: [] }), deps),
    ],
    [
      "PATCH",
      (deps: PositionsDeps) =>
        handlePatchPosition(patch({ valueCents: 1 }), ID_BOVA, deps),
    ],
    ["DELETE", (deps: PositionsDeps) => handleDeletePosition(ID_BOVA, deps)],
  ] as const;

  it.each(calls)(
    "%s sem sessão responde 401 sem tocar o banco",
    async (_, call) => {
      const { deps, calls: repoCalls } = setup(undefined, {
        getUserId: async () => null,
      });
      const response = await call(deps);
      expect(response.status).toBe(401);
      expect(
        ((await response.json()) as { erro: { codigo: string } }).erro.codigo,
      ).toBe("nao-autenticado");
      expect(repoCalls).toEqual([]);
    },
  );

  it.each(calls)(
    "%s com banco fora do ar responde 503 sem dado da posição no log",
    async (_, call) => {
      const failing = new Error(`falha com ${MARKER_CODE} e ${MARKER_VALUE}`);
      const broken: PositionsRepository = {
        list: async () => {
          throw failing;
        },
        find: async () => {
          throw failing;
        },
        replace: async () => {
          throw failing;
        },
        update: async () => {
          throw failing;
        },
        remove: async () => {
          throw failing;
        },
      };
      const { deps, lines } = setup(undefined, { repository: broken });
      const response = await call(deps);
      expect(response.status).toBe(503);
      const text = await response.text();
      expect(JSON.parse(text).erro.codigo).toBe("banco-indisponivel");
      expectClean(text);
      expect(lines).toEqual(["posicoes banco=indisponivel classe=Error"]);
      lines.forEach(expectClean);
    },
  );

  it("falha ao ler a sessão responde 503", async () => {
    const { deps } = setup(undefined, {
      getUserId: async () => {
        throw new Error("sessão");
      },
    });
    expect((await handleListPositions(deps)).status).toBe(503);
  });

  it.each([
    [
      "PUT",
      (deps: PositionsDeps) => handleReplacePositions(put("{não é json"), deps),
    ],
    [
      "PATCH",
      (deps: PositionsDeps) =>
        handlePatchPosition(patch("{não é json"), ID_BOVA, deps),
    ],
  ] as const)(
    "%s com corpo que não é JSON responde 400 json-invalido",
    async (_, call) => {
      const { deps } = setup();
      const response = await call(deps);
      expect(response.status).toBe(400);
      expect(
        ((await response.json()) as { erro: { codigo: string } }).erro.codigo,
      ).toBe("json-invalido");
    },
  );

  it("erros de validação e de repetição não repetem código, descrição nem valor", async () => {
    const { deps, lines } = setup([]);
    const responses = await Promise.all([
      handleReplacePositions(
        put({
          positions: [
            {
              code: MARKER_CODE,
              description: MARKER_CODE,
              valueCents: -MARKER_VALUE,
              mapping: "automatic",
            },
          ],
        }),
        deps,
      ),
      handleReplacePositions(
        put({
          positions: [
            {
              code: MARKER_CODE,
              valueCents: MARKER_VALUE,
              mapping: "automatic",
            },
            {
              code: MARKER_CODE,
              valueCents: MARKER_VALUE,
              mapping: "automatic",
            },
          ],
        }),
        deps,
      ),
      handleReplacePositions(
        put({
          positions: [
            {
              code: MARKER_CODE.repeat(5),
              valueCents: MARKER_VALUE,
              mapping: "automatic",
            },
          ],
        }),
        deps,
      ),
    ]);
    for (const response of responses) {
      expect(response.status).toBe(422);
      expectClean(await response.text());
    }
    expect(lines).toEqual([]);
  });
});

describe("quantidade nas posições (CA12)", () => {
  type PositionBody = { position: { quantity: unknown } };
  type ErrorBody = {
    erro: { codigo: string; campos: Array<{ campo: string }> };
  };
  const item = { code: "BOVA11", valueCents: 1, mapping: "automatic" };
  const INVALID = [0, 1.5, -1, "10", 1_000_000_000_001];

  it("PUT grava e devolve quantity, inclusive no limite da faixa", async () => {
    const { deps, rows } = setup([]);
    const response = await handleReplacePositions(
      put({ positions: [{ ...item, quantity: 1_000_000_000_000 }] }),
      deps,
    );
    expect(response.status).toBe(200);
    expect(((await response.json()) as Body).positions[0]?.quantity).toBe(
      1_000_000_000_000,
    );
    expect(rows()[0]?.quantity).toBe(1_000_000_000_000);
  });

  it("PUT sem quantity grava null", async () => {
    const { deps, rows } = setup([row({ quantity: 10 })]);
    await handleReplacePositions(
      put({ positions: [{ ...item, id: ID_BOVA }] }),
      deps,
    );
    expect(rows()[0]?.quantity).toBeNull();
  });

  it("PATCH só com quantity é aceito, inclusive null", async () => {
    const { deps } = setup([row({})]);
    for (const quantity of [25, null]) {
      const response = await handlePatchPosition(
        patch({ quantity }),
        ID_BOVA,
        deps,
      );
      expect(response.status).toBe(200);
      expect(((await response.json()) as PositionBody).position.quantity).toBe(
        quantity,
      );
    }
  });

  it.each(INVALID)(
    "PUT com quantity %s responde 422 no campo, sem gravar nem repetir o valor",
    async (quantity) => {
      const { deps, calls } = setup();
      const response = await handleReplacePositions(
        put({ positions: [{ ...item, quantity }] }),
        deps,
      );
      expect(response.status).toBe(422);
      const body = (await response.json()) as ErrorBody;
      expect(body.erro.campos).toEqual([{ indice: 0, campo: "quantity" }]);
      expect(Object.keys(body.erro.campos[0]!)).toEqual(["indice", "campo"]);
      expect(JSON.stringify(body)).not.toContain("1000000000001");
      expect(calls).not.toContain("replace");
    },
  );

  it.each(INVALID)(
    "PATCH com quantity %s responde 422 no campo, sem gravar",
    async (quantity) => {
      const { deps, calls } = setup();
      const response = await handlePatchPosition(
        patch({ quantity }),
        ID_BOVA,
        deps,
      );
      expect(response.status).toBe(422);
      const text = await response.text();
      expect((JSON.parse(text) as ErrorBody).erro.campos).toEqual([
        { indice: 0, campo: "quantity" },
      ]);
      expect(text).not.toContain("1000000000001");
      expect(calls).not.toContain("update");
    },
  );
});
