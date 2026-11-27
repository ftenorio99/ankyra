import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { createProxy } from "./proxy";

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
    "/icon/192",
    "/icon/512",
    "/icon/maskable",
    "/apple-icon",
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
    "/icon/192/extra",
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
