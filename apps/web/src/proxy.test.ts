import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { createApiKeyAuthenticator } from "./server/api-keys/authenticate";
import {
  fakeApiKeyAttempts,
  fakeApiKeysRepository,
} from "./server/api-keys/fakes";
import {
  apiKeyPrefix,
  generateApiKey,
  hashApiKey,
} from "./server/api-keys/key";
import { createProxy, type SessionLookup } from "./proxy";

const withSession = createProxy(async () => ({ user: { id: "1" } }));
const withoutSession = createProxy(async () => null);
const databaseDown = createProxy(async () => {
  throw new Error(
    "connection refused: postgres://usuario:segredo@localhost/ankyra",
  );
});

const request = (path: string) =>
  new NextRequest(`http://localhost:3000${path}`);
const isPassThrough = (response: Response) =>
  response.headers.get("x-middleware-next") === "1";

describe("proxy: proteção das rotas", () => {
  it("CA8: sem sessão, uma tela redireciona para /entrar", async () => {
    const response = await withoutSession(request("/"));
    expect(response.status).toBe(307);
    expect(new URL(response.headers.get("location") ?? "").pathname).toBe(
      "/entrar",
    );
  });

  it("CA8: com sessão, a tela passa", async () => {
    expect(isPassThrough(await withSession(request("/")))).toBe(true);
  });

  it("CA9: sem sessão, uma rota /api/* responde 401 com erro.nao_autenticado", async () => {
    const response = await withoutSession(request("/api/qualquer-rota"));
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      erro: { codigo: "nao_autenticado", mensagem: "Entre para continuar." },
    });
  });

  it.each([
    "/api/saude",
    "/api/auth/sign-in/email",
    "/api/jobs/selic",
    "/_next/static/chunk.js",
    "/favicon.ico",
    "/manifest.webmanifest",
    "/icons/192.png",
  ])("CA9: %s não passa pela checagem de sessão", async (path) => {
    expect(isPassThrough(await databaseDown(request(path)))).toBe(true);
  });

  it.each([
    "/manifest.webmanifest",
    "/icons/ankyra-icone-192.png",
    "/icons/ankyra-icone-maskable-512.png",
    "/icons/apple-touch-icon.png",
    "/sw.js",
  ])("CA13 (SPEC-4): %s é público para o PWA", async (path) => {
    expect(isPassThrough(await withoutSession(request(path)))).toBe(true);
  });

  it.each([
    "/",
    "/carteira",
    "/plano",
    "/sinais",
    "/evolucao",
    "/aprender",
    "/icon/192",
    "/sw.js.map",
  ])("CA13 (SPEC-4): %s continua exigindo sessão", async (path) => {
    const response = await withoutSession(request(path));
    expect(response.status).toBe(307);
  });

  it("/entrar fica aberto sem sessão e redireciona para / com sessão", async () => {
    expect(isPassThrough(await withoutSession(request("/entrar")))).toBe(true);
    const response = await withSession(request("/entrar"));
    expect(response.status).toBe(307);
    expect(new URL(response.headers.get("location") ?? "").pathname).toBe("/");
  });

  it("um caminho que só começa igual a uma rota liberada continua protegido", async () => {
    expect((await withoutSession(request("/api/saudeX"))).status).toBe(401);
    expect((await withoutSession(request("/api/authors"))).status).toBe(401);
  });

  it("CA11: com o banco indisponível, responde 503 com erro.indisponivel e sem detalhe do erro", async () => {
    const response = await databaseDown(request("/api/posicoes"));
    expect(response.status).toBe(503);
    const text = await response.text();
    expect(JSON.parse(text)).toEqual({
      erro: {
        codigo: "indisponivel",
        mensagem: "Serviço indisponível. Tente de novo em instantes.",
      },
    });
    expect(text).not.toContain("postgres");
    expect(text).not.toContain("segredo");
  });
});

describe("proxy: lição inexistente (SPEC-78 CA12)", () => {
  const rewrite = (response: Response) =>
    response.headers.get("x-middleware-rewrite");

  it.each([
    "/aprender/09-nao-existe",
    "/aprender/%3Cscript%3Ealert(1)%3C%2Fscript%3E",
    "/aprender/01-o-desafio-do-investidor-brasileiro.md",
  ])("com sessão, %s vai para a página de não encontrado", async (path) => {
    const response = await withSession(request(path));
    expect(new URL(rewrite(response) ?? "").pathname).toBe(
      "/_licao-inexistente",
    );
  });

  it.each([
    "/aprender",
    "/aprender/06-a-carteira-ancora",
    "/aprender/glossario",
  ])("com sessão, %s passa", async (path) => {
    const response = await withSession(request(path));
    expect(isPassThrough(response)).toBe(true);
  });

  it("sem sessão, uma lição inexistente também vai para /entrar", async () => {
    const response = await withoutSession(request("/aprender/09-nao-existe"));
    expect(response.status).toBe(307);
    expect(rewrite(response)).toBeNull();
  });
});

describe("proxy: chave de API (SPEC-95)", () => {
  const KEY = generateApiKey();
  const IP = "203.0.113.9";

  async function proxyWithKeys(options: { lookup?: SessionLookup } = {}) {
    const { repository, rows } = fakeApiKeysRepository();
    await repository.create({
      userId: "user-1",
      name: "notebook",
      prefix: apiKeyPrefix(KEY),
      keyHash: hashApiKey(KEY),
      now: new Date(),
    });
    const lookup = vi.fn(options.lookup ?? (async () => null));
    const proxy = createProxy(
      lookup,
      createApiKeyAuthenticator({
        repository,
        attempts: fakeApiKeyAttempts(),
      }),
    );
    return { proxy, lookup, rows };
  }

  const call = (
    path: string,
    init: { method?: string; authorization?: string } = {},
  ) =>
    new NextRequest(`http://localhost:3000${path}`, {
      method: init.method ?? "GET",
      headers: {
        "x-forwarded-for": IP,
        ...(init.authorization && { authorization: init.authorization }),
      },
    });

  it.each([
    "/api/hoje",
    "/api/posicoes",
    "/api/evolucao",
    "/api/plano/fechamentos",
    "/api/plano/fechamentos/2026-12",
  ])("CA7: chave válida e sem cookie passa em GET %s", async (path) => {
    const { proxy, lookup } = await proxyWithKeys();
    const response = await proxy(
      call(path, { authorization: `Bearer ${KEY}` }),
    );
    expect(isPassThrough(response)).toBe(true);
    expect(lookup).not.toHaveBeenCalled();
  });

  it("SPEC-96 CA1: chave válida e sem cookie passa em POST /api/plano/simular", async () => {
    const { proxy, lookup } = await proxyWithKeys();
    const response = await proxy(
      call("/api/plano/simular", {
        method: "POST",
        authorization: `Bearer ${KEY}`,
      }),
    );
    expect(isPassThrough(response)).toBe(true);
    expect(lookup).not.toHaveBeenCalled();
  });

  it("CA8: chave inválida responde 401 chave-invalida, igual em todos os casos", async () => {
    const { proxy } = await proxyWithKeys();
    const bodies = new Set<string>();
    for (const authorization of [
      `Bearer ${generateApiKey()}`,
      "Bearer ank_curta",
      "Bearer",
    ]) {
      const response = await proxy(call("/api/hoje", { authorization }));
      expect(response.status).toBe(401);
      bodies.add(JSON.stringify(await response.json()));
    }
    expect(bodies.size).toBe(1);
    expect([...bodies][0]).toContain("chave-invalida");
  });

  it.each([
    ["PUT", "/api/posicoes"],
    ["PATCH", "/api/preferencias"],
    ["POST", "/api/plano/concluir"],
    ["PUT", "/api/plano/simular"],
    ["POST", "/api/plano/simular/"],
    ["POST", "/api/hoje"],
    ["POST", "/api/plano/fechamentos/2026-12/reabrir"],
    ["GET", "/api/preferencias"],
    ["GET", "/api/open-finance/conexoes"],
    ["GET", "/api/rota-inventada"],
    ["HEAD", "/api/hoje"],
    ["OPTIONS", "/api/hoje"],
    ["GET", "/api/chaves"],
    ["POST", "/api/chaves"],
    ["DELETE", "/api/chaves/00000000-0000-4000-8000-000000000001"],
  ])("CA9: chave válida em %s %s responde 403", async (method, path) => {
    const { proxy } = await proxyWithKeys();
    const response = await proxy(
      call(path, { method, authorization: `Bearer ${KEY}` }),
    );
    expect(response.status).toBe(403);
    expect(response.headers.get("x-middleware-next")).toBeNull();
    expect((await response.json()).erro.codigo).toBe("chave-sem-permissao");
  });

  it("CA10: Bearer exclui o cookie, nos dois sentidos", async () => {
    const { proxy, lookup } = await proxyWithKeys({
      lookup: async () => ({ user: { id: "1" } }),
    });
    const invalid = await proxy(
      call("/api/hoje", { authorization: `Bearer ${generateApiKey()}` }),
    );
    expect(invalid.status).toBe(401);
    const write = await proxy(
      call("/api/posicoes", { method: "PUT", authorization: `Bearer ${KEY}` }),
    );
    expect(write.status).toBe(403);
    expect(lookup).not.toHaveBeenCalled();
  });

  it("CA11: a chave não abre telas", async () => {
    const { proxy } = await proxyWithKeys();
    const response = await proxy(
      call("/carteira", { authorization: `Bearer ${KEY}` }),
    );
    expect(response.status).toBe(307);
    expect(new URL(response.headers.get("location") ?? "").pathname).toBe(
      "/entrar",
    );
  });

  it("CA11: rotas públicas, de job e requisições sem Bearer se comportam como antes", async () => {
    const { proxy } = await proxyWithKeys();
    for (const path of ["/api/saude", "/api/jobs/selic", "/api/auth/x"]) {
      expect(
        isPassThrough(
          await proxy(call(path, { authorization: "Bearer lixo" })),
        ),
      ).toBe(true);
    }
    const basic = await proxy(
      call("/api/hoje", { authorization: "Basic dXNlcjpzZW5oYQ==" }),
    );
    expect(basic.status).toBe(401);
    expect((await basic.json()).erro.codigo).toBe("nao_autenticado");
    const session = await (
      await proxyWithKeys({ lookup: async () => ({ user: { id: "1" } }) })
    ).proxy(call("/api/hoje"));
    expect(isPassThrough(session)).toBe(true);
  });

  it("CA12: depois de 10 chaves inválidas, a 11ª responde 429 com Retry-After", async () => {
    const { proxy } = await proxyWithKeys();
    for (let i = 0; i < 10; i += 1) {
      const response = await proxy(
        call("/api/hoje", { authorization: `Bearer ${generateApiKey()}` }),
      );
      expect(response.status).toBe(401);
    }
    const blocked = await proxy(
      call("/api/hoje", { authorization: `Bearer ${KEY}` }),
    );
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect((await blocked.json()).erro.codigo).toBe("muitas-tentativas");
  });

  it("CA14: banco fora do ar responde 503 sem vazar a chave", async () => {
    const proxy = createProxy(
      async () => null,
      async () => {
        throw new Error(`postgres://u:segredo@db/x ${KEY}`);
      },
    );
    const response = await proxy(
      call("/api/hoje", { authorization: `Bearer ${KEY}` }),
    );
    expect(response.status).toBe(503);
    const text = JSON.stringify(await response.json());
    expect(text).not.toContain(KEY);
    expect(text).not.toContain("segredo");
  });
});
