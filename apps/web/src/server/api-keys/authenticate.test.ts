import { describe, expect, it } from "vitest";
import { createApiKeyAuthenticator } from "./authenticate";
import { fakeApiKeyAttempts, fakeApiKeysRepository } from "./fakes";
import { apiKeyPrefix, generateApiKey, hashApiKey } from "./key";
import type { ApiKeysRepository } from "./repository";

const T0 = new Date("2026-12-14T12:00:00Z");
const at = (seconds: number) => new Date(T0.getTime() + seconds * 1000);

async function setup() {
  const { repository, rows } = fakeApiKeysRepository();
  const key = generateApiKey();
  const created = await repository.create({
    userId: "user-1",
    name: "notebook",
    prefix: apiKeyPrefix(key),
    keyHash: hashApiKey(key),
    now: T0,
  });
  const attempts = fakeApiKeyAttempts();
  let now = T0;
  const authenticate = createApiKeyAuthenticator({
    repository,
    attempts,
    now: () => now,
  });
  return {
    key,
    created,
    rows,
    repository,
    authenticate,
    setNow: (value: Date) => {
      now = value;
    },
  };
}

const ask = (bearer: string, method = "GET", pathname = "/api/hoje") => ({
  method,
  pathname,
  ip: "203.0.113.9",
  bearer,
});

describe("autenticação por chave (SPEC-95)", () => {
  it("CA7: chave válida numa rota liberada passa", async () => {
    const { key, authenticate } = await setup();
    expect(await authenticate(ask(key))).toEqual({ status: "ok" });
  });

  it("CA8: inexistente, malformada, vazia e revogada dão o mesmo resultado", async () => {
    const { key, created, repository, authenticate } = await setup();
    await repository.revoke("user-1", created.id, T0);
    for (const bearer of [key, generateApiKey(), "ank_x", ""]) {
      expect(await authenticate(ask(bearer))).toEqual({ status: "invalid" });
    }
  });

  it("CA9: chave válida em método ou rota fora da lista dá 403, antes de qualquer handler", async () => {
    const { key, authenticate } = await setup();
    for (const [method, path] of [
      ["PUT", "/api/posicoes"],
      ["PATCH", "/api/preferencias"],
      ["POST", "/api/plano/concluir"],
      ["POST", "/api/plano/fechamentos/2026-12/reabrir"],
      ["GET", "/api/preferencias"],
      ["GET", "/api/open-finance/conexoes"],
      ["GET", "/api/rota-inventada"],
      ["HEAD", "/api/hoje"],
      ["OPTIONS", "/api/hoje"],
    ] as const) {
      expect(await authenticate(ask(key, method, path))).toEqual({
        status: "forbidden",
      });
    }
  });

  it("SPEC-96 CA1: chave válida em POST /api/plano/simular passa", async () => {
    const { key, authenticate } = await setup();
    expect(await authenticate(ask(key, "POST", "/api/plano/simular"))).toEqual({
      status: "ok",
    });
  });

  it("CA9: chave inválida numa rota fora da lista responde 401, não 403", async () => {
    const { authenticate } = await setup();
    expect(
      await authenticate(ask(generateApiKey(), "PUT", "/api/posicoes")),
    ).toEqual({ status: "invalid" });
  });

  it("CA12: depois de 10 chaves inválidas do IP, a 11ª requisição é barrada mesmo com chave válida, até a janela passar", async () => {
    const { key, authenticate, setNow } = await setup();
    for (let i = 0; i < 10; i += 1) {
      expect(await authenticate(ask(generateApiKey()))).toEqual({
        status: "invalid",
      });
    }
    setNow(at(20));
    expect(await authenticate(ask(key))).toEqual({
      status: "blocked",
      retryAfter: 40,
    });
    setNow(at(61));
    expect(await authenticate(ask(key))).toEqual({ status: "ok" });
  });

  it("CA12: requisições válidas não contam e outro IP não é afetado", async () => {
    const { key, authenticate } = await setup();
    for (let i = 0; i < 30; i += 1) {
      expect(await authenticate(ask(key))).toEqual({ status: "ok" });
    }
    for (let i = 0; i < 10; i += 1) {
      await authenticate({ ...ask(generateApiKey()), ip: "198.51.100.1" });
    }
    expect(await authenticate(ask(key))).toEqual({ status: "ok" });
  });

  it("CA13: o uso aceito grava lastUsedAt no máximo uma vez a cada 60 segundos", async () => {
    const { key, rows, authenticate, setNow } = await setup();
    await authenticate(ask(key));
    expect(rows[0]?.lastUsedAt).toEqual(T0);
    setNow(at(30));
    await authenticate(ask(key));
    expect(rows[0]?.lastUsedAt).toEqual(T0);
    setNow(at(61));
    await authenticate(ask(key));
    expect(rows[0]?.lastUsedAt).toEqual(at(61));
  });

  it("CA13: respostas 401, 403 e 429 não alteram lastUsedAt", async () => {
    const { key, rows, authenticate, setNow } = await setup();
    setNow(at(120));
    await authenticate(ask(key, "POST", "/api/hoje"));
    await authenticate(ask(generateApiKey()));
    expect(rows[0]?.lastUsedAt).toBeNull();
    for (let i = 0; i < 10; i += 1) await authenticate(ask(generateApiKey()));
    await authenticate(ask(key));
    expect(rows[0]?.lastUsedAt).toBeNull();
  });

  it("CA14: com o banco fora do ar, dá indisponível e nada vaza", async () => {
    const { key } = await setup();
    const leak = `postgres://u:segredo@db/x ${key}`;
    const broken: ApiKeysRepository = {
      ...fakeApiKeysRepository().repository,
      findActiveByHash: async () => {
        throw new Error(leak);
      },
    };
    const authenticate = createApiKeyAuthenticator({
      repository: broken,
      attempts: fakeApiKeyAttempts(),
    });
    const decision = await authenticate(ask(key));
    expect(decision).toEqual({ status: "unavailable" });
    expect(JSON.stringify(decision)).not.toContain(key);
  });
});
