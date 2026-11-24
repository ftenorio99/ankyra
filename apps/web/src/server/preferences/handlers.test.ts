import { describe, expect, it, vi } from "vitest";
import { METHODOLOGY_VERSION } from "../plan/simulation";
import type { PreferenceRow, PreferencesRepository } from "./repository";
import { DEFAULT_PREFERENCE_ROW } from "./repository";
import { handleGetPreferences, handlePatchPreferences } from "./handlers";

const NOW = new Date("2026-11-24T12:00:00Z");

function fakeRepository(initial: PreferenceRow | null = null) {
  let row: PreferenceRow | null = initial;
  const repository: PreferencesRepository = {
    read: async () => ({ ...(row ?? DEFAULT_PREFERENCE_ROW) }),
    update: async (_userId, patch) => {
      row = { ...(row ?? DEFAULT_PREFERENCE_ROW), ...patch };
      return { ...row };
    },
  };
  return repository;
}

function deps(repository = fakeRepository(), overrides = {}) {
  return {
    getUserId: async () => "user-1",
    repository,
    now: () => NOW,
    log: vi.fn(),
    ...overrides,
  };
}

const patch = (body: unknown) =>
  new Request("http://localhost/api/preferencias", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

describe("GET /api/preferencias (SPEC-50 CA1)", () => {
  it("sem linha em preferences, responde os padrões e a versão da metodologia, com no-store", async () => {
    const response = await handleGetPreferences(deps());
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({
      theme: "system",
      defaultContributionCents: 500_000,
      minOrderCents: 10_000,
      roundLotCents: 1_000,
      methodologyVersion: METHODOLOGY_VERSION,
    });
  });
});

describe("PATCH /api/preferencias (SPEC-50 CA2, CA4)", () => {
  it("CA2: atualiza só o campo enviado e responde com o valor gravado", async () => {
    const repository = fakeRepository({
      theme: "light",
      defaultContributionCents: 300_000,
      minOrderCents: 10_000,
      roundLotCents: 1_000,
    });
    const response = await handlePatchPreferences(
      patch({ theme: "dark" }),
      deps(repository),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.theme).toBe("dark");
    expect(body.defaultContributionCents).toBe(300_000);
  });

  it("CA4: corpo que não é JSON dá 400 json-invalido", async () => {
    const response = await handlePatchPreferences(patch("{não-é-json"), deps());
    expect(response.status).toBe(400);
    expect((await response.json()).erro.codigo).toBe("json-invalido");
  });

  it("CA4: corpo vazio, campo desconhecido e tema inválido dão 422 com os nomes dos campos e sem valores", async () => {
    const empty = await handlePatchPreferences(patch({}), deps());
    expect(empty.status).toBe(422);
    expect((await empty.json()).erro.campos).toEqual([{ campo: "corpo" }]);

    const unknown = await handlePatchPreferences(
      patch({ apelido: "segredo-123" }),
      deps(),
    );
    expect(unknown.status).toBe(422);
    const unknownBody = await unknown.text();
    expect(unknownBody).toContain('"campo":"apelido"');
    expect(unknownBody).not.toContain("segredo-123");

    const theme = await handlePatchPreferences(
      patch({ theme: "azul" }),
      deps(),
    );
    expect(theme.status).toBe(422);
    expect((await theme.json()).erro.campos).toEqual([{ campo: "theme" }]);
  });

  it("CA4: o múltiplo de arredondamento zero é recusado com o nome do campo", async () => {
    const response = await handlePatchPreferences(
      patch({ roundLotCents: 0 }),
      deps(),
    );
    expect(response.status).toBe(422);
    expect((await response.json()).erro.campos).toEqual([
      { campo: "roundLotCents" },
    ]);
  });
});

describe("autenticação e banco (SPEC-50 CA5)", () => {
  it("CA5: sem sessão, GET e PATCH dão 401 nao-autenticado", async () => {
    const noSession = deps(fakeRepository(), { getUserId: async () => null });
    const get = await handleGetPreferences(noSession);
    expect(get.status).toBe(401);
    expect((await get.json()).erro.codigo).toBe("nao-autenticado");
    const patched = await handlePatchPreferences(
      patch({ theme: "dark" }),
      noSession,
    );
    expect(patched.status).toBe(401);
  });

  it("CA5: com o banco fora, 503 banco-indisponivel e o log só com a classe do erro", async () => {
    const log = vi.fn();
    const failing: PreferencesRepository = {
      read: async () => {
        throw new TypeError("preferences 0.0.0 valor 99999");
      },
      update: async () => {
        throw new TypeError("preferences 0.0.0 valor 99999");
      },
    };
    const response = await handleGetPreferences(deps(failing, { log }));
    expect(response.status).toBe(503);
    expect((await response.json()).erro.codigo).toBe("banco-indisponivel");
    expect(log).toHaveBeenCalledWith(
      "preferencias banco=indisponivel classe=TypeError",
    );
    expect(log.mock.calls.flat().join(" ")).not.toContain("99999");
  });
});
