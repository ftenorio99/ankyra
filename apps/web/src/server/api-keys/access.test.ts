import { describe, expect, it } from "vitest";
import { isApiKeyRouteAllowed } from "./access";

describe("rotas liberadas para chave (SPEC-95 CA9)", () => {
  it.each([
    "/api/hoje",
    "/api/posicoes",
    "/api/evolucao",
    "/api/plano/fechamentos",
    "/api/plano/fechamentos/2026-12",
  ])("GET %s é liberado", (path) => {
    expect(isApiKeyRouteAllowed("GET", path)).toBe(true);
  });

  it.each(["POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"])(
    "%s nunca é liberado",
    (method) => {
      expect(isApiKeyRouteAllowed(method, "/api/hoje")).toBe(false);
      expect(isApiKeyRouteAllowed(method, "/api/posicoes")).toBe(false);
    },
  );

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
