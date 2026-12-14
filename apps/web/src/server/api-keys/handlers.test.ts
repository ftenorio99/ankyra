import { describe, expect, it, vi } from "vitest";
import {
  handleCreateApiKey,
  handleListApiKeys,
  handleRevokeApiKey,
} from "./handlers";
import { fakeApiKeysRepository } from "./fakes";
import { hashApiKey } from "./key";

const NOW = new Date("2026-12-14T12:00:00Z");

function setup(overrides = {}) {
  const { repository, rows } = fakeApiKeysRepository();
  const log = vi.fn();
  const deps = {
    getUserId: async () => "user-1" as string | null,
    repository,
    now: () => NOW,
    log,
    ...overrides,
  };
  return { deps, rows, log };
}

const post = (body: unknown) =>
  new Request("http://localhost/api/chaves", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

describe("POST /api/chaves (SPEC-95 CA1, CA2)", () => {
  it("CA1: cria a chave e devolve o valor completo uma única vez, com no-store", async () => {
    const { deps, rows } = setup();
    const response = await handleCreateApiKey(post({ name: "notebook" }), deps);
    expect(response.status).toBe(201);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const body = await response.json();
    expect(body).toEqual({
      id: rows[0]?.id,
      name: "notebook",
      prefix: body.key.slice(0, 8),
      scope: "read",
      createdAt: NOW.toISOString(),
      lastUsedAt: null,
      key: body.key,
    });
    expect(body.key).toMatch(/^ank_[A-Za-z0-9_-]{43}$/);
  });

  it("CA3: grava o hash e o prefixo, nunca a chave completa", async () => {
    const { deps, rows } = setup();
    const body = await (
      await handleCreateApiKey(post({ name: "notebook" }), deps)
    ).json();
    expect(rows[0]?.keyHash).toBe(hashApiKey(body.key));
    expect(JSON.stringify(rows)).not.toContain(body.key);
  });

  it("CA2: o nome é aparado", async () => {
    const { deps, rows } = setup();
    const response = await handleCreateApiKey(
      post({ name: "  celular  " }),
      deps,
    );
    expect(response.status).toBe(201);
    expect(rows[0]?.name).toBe("celular");
  });

  it.each([
    ["vazio", { name: "" }],
    ["só espaços", { name: "   " }],
    ["61 caracteres", { name: "a".repeat(61) }],
    ["ausente", {}],
    ["campo desconhecido", { name: "x", scope: "write" }],
    ["tipo errado", { name: 7 }],
  ])("CA2: nome %s responde 422 e não grava", async (_label, body) => {
    const { deps, rows } = setup();
    const response = await handleCreateApiKey(post(body), deps);
    expect(response.status).toBe(422);
    expect((await response.json()).erro.codigo).toBe("dados-invalidos");
    expect(rows).toHaveLength(0);
  });

  it("CA2: aceita 60 caracteres", async () => {
    const { deps } = setup();
    const response = await handleCreateApiKey(
      post({ name: "a".repeat(60) }),
      deps,
    );
    expect(response.status).toBe(201);
  });

  it("CA2: corpo que não é JSON responde 400 json-invalido", async () => {
    const { deps, rows } = setup();
    const response = await handleCreateApiKey(post("{nome"), deps);
    expect(response.status).toBe(400);
    expect((await response.json()).erro.codigo).toBe("json-invalido");
    expect(rows).toHaveLength(0);
  });

  it("sem sessão, responde 401", async () => {
    const { deps } = setup({ getUserId: async () => null });
    const response = await handleCreateApiKey(post({ name: "x" }), deps);
    expect(response.status).toBe(401);
  });

  it("CA14: falha do banco responde 503 sem vazar a mensagem nem o corpo", async () => {
    const { deps, log } = setup();
    deps.repository.create = async () => {
      throw new Error("postgres://u:segredo@db/x");
    };
    const response = await handleCreateApiKey(post({ name: "x" }), deps);
    expect(response.status).toBe(503);
    expect(JSON.stringify(await response.json())).not.toContain("segredo");
    expect(log.mock.calls.join()).not.toContain("segredo");
  });
});

describe("GET /api/chaves (SPEC-95 CA4)", () => {
  it("lista só as ativas, da mais nova para a mais antiga, sem key nem hash", async () => {
    const { deps } = setup();
    let tick = 0;
    deps.now = () => new Date(NOW.getTime() + tick++ * 1000);
    const first = await (
      await handleCreateApiKey(post({ name: "um" }), deps)
    ).json();
    const second = await (
      await handleCreateApiKey(post({ name: "dois" }), deps)
    ).json();
    await handleRevokeApiKey(first.id, deps);
    const third = await (
      await handleCreateApiKey(post({ name: "tres" }), deps)
    ).json();

    const response = await handleListApiKeys(deps);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.keys.map((key: { name: string }) => key.name)).toEqual([
      "tres",
      "dois",
    ]);
    expect(body.keys[0].id).toBe(third.id);
    expect(body.keys[1].id).toBe(second.id);
    const text = JSON.stringify(body);
    expect(text).not.toContain(second.key);
    expect(text).not.toContain("hash");
    expect(body.keys[0]).not.toHaveProperty("key");
  });

  it("sem chaves, responde { keys: [] }", async () => {
    const { deps } = setup();
    const response = await handleListApiKeys(deps);
    expect(await response.json()).toEqual({ keys: [] });
  });

  it("sem sessão, responde 401", async () => {
    const { deps } = setup({ getUserId: async () => null });
    expect((await handleListApiKeys(deps)).status).toBe(401);
  });
});

describe("DELETE /api/chaves/:id (SPEC-95 CA5)", () => {
  it("revoga e responde 204; a chave sai da lista", async () => {
    const { deps, rows } = setup();
    const created = await (
      await handleCreateApiKey(post({ name: "x" }), deps)
    ).json();
    const response = await handleRevokeApiKey(created.id, deps);
    expect(response.status).toBe(204);
    expect(rows[0]?.revokedAt).toEqual(NOW);
    expect(
      await deps.repository.findActiveByHash(rows[0]?.keyHash ?? ""),
    ).toBeNull();
  });

  it("id inexistente, já revogado ou que não é UUID responde 404 chave-inexistente", async () => {
    const { deps } = setup();
    const created = await (
      await handleCreateApiKey(post({ name: "x" }), deps)
    ).json();
    await handleRevokeApiKey(created.id, deps);
    for (const id of [
      created.id,
      "00000000-0000-4000-8000-0000000000ff",
      "nao-e-uuid",
    ]) {
      const response = await handleRevokeApiKey(id, deps);
      expect(response.status).toBe(404);
      expect((await response.json()).erro.codigo).toBe("chave-inexistente");
    }
  });

  it("CA6: sem sessão, responde 401 e não revoga", async () => {
    const { deps, rows } = setup();
    const created = await (
      await handleCreateApiKey(post({ name: "x" }), deps)
    ).json();
    const signedOut = { ...deps, getUserId: async () => null };
    expect((await handleRevokeApiKey(created.id, signedOut)).status).toBe(401);
    expect(rows[0]?.revokedAt).toBeNull();
  });

  it("não revoga a chave de outro usuário", async () => {
    const { deps } = setup();
    const created = await (
      await handleCreateApiKey(post({ name: "x" }), deps)
    ).json();
    const other = { ...deps, getUserId: async () => "user-2" };
    expect((await handleRevokeApiKey(created.id, other)).status).toBe(404);
  });
});
