import { describe, expect, it } from "vitest";
import { isApiKeyRouteAllowed } from "./access";

describe("rotas liberadas para chave (SPEC-95 CA9, SPEC-96 CA2)", () => {
  it.each([
    "/api/hoje",
    "/api/posicoes",
    "/api/evolucao",
    "/api/plano/fechamentos",
    "/api/plano/fechamentos/2026-12",
  ])("GET %s é liberado", (path) => {
    expect(isApiKeyRouteAllowed("GET", path)).toBe(true);
  });

  it("POST /api/plano/simular é liberado", () => {
    expect(isApiKeyRouteAllowed("POST", "/api/plano/simular")).toBe(true);
  });

  it.each(["POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"])(
    "%s nunca é liberado nas rotas de leitura",
    (method) => {
      expect(isApiKeyRouteAllowed(method, "/api/hoje")).toBe(false);
      expect(isApiKeyRouteAllowed(method, "/api/posicoes")).toBe(false);
    },
  );

  it.each([
    ["GET", "/api/plano/simular"],
    ["PUT", "/api/plano/simular"],
    ["PATCH", "/api/plano/simular"],
    ["DELETE", "/api/plano/simular"],
    ["HEAD", "/api/plano/simular"],
    ["OPTIONS", "/api/plano/simular"],
    ["POST", "/api/plano/simular/"],
    ["POST", "/api/plano/simular/extra"],
    ["POST", "/api/hoje"],
    ["POST", "/api/plano/concluir"],
    ["POST", "/api/plano/fechamentos/2026-12/reabrir"],
    ["PUT", "/api/posicoes"],
    ["PATCH", "/api/preferencias"],
  ])("%s %s não é liberado", (method, path) => {
    expect(isApiKeyRouteAllowed(method, path)).toBe(false);
  });

  it.each([
    "/api/preferencias",
    "/api/open-finance/conexoes",
    "/api/plano/simular",
    "/api/plano/concluir",
    "/api/plano/fechamentos/2026-12/reabrir",
    "/api/posicoes/abc",
    "/api/chaves",
    "/api/hoje/",
    "/api/hoje/extra",
    "/api/rota-inventada",
    "/carteira",
  ])("GET %s não é liberado", (path) => {
    expect(isApiKeyRouteAllowed("GET", path)).toBe(false);
  });
});
