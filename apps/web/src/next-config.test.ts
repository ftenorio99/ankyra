import { describe, expect, it, vi } from "vitest";
import nextConfig from "../next.config";

describe("next.config: arquivos das lições no build (SPEC-81 CA12)", () => {
  it.each(["/", "/carteira", "/plano", "/sinais", "/evolucao"])(
    "a rota %s leva content/aprender/",
    (route) => {
      expect(nextConfig.outputFileTracingIncludes?.[route]).toStrictEqual([
        "../../content/aprender/*.md",
      ]);
    },
  );
});

describe("next.config: produção (SPEC-92)", () => {
  it("CA1: gera o pacote standalone só no build da imagem (NEXT_OUTPUT)", async () => {
    expect(nextConfig.output).toBeUndefined();
    vi.stubEnv("NEXT_OUTPUT", "standalone");
    vi.resetModules();
    const { default: imageConfig } = await import("../next.config");
    expect(imageConfig.output).toBe("standalone");
    vi.unstubAllEnvs();
  });

  it("CA5: envia os cabeçalhos de segurança em todas as rotas", async () => {
    const rules = await nextConfig.headers!();
    const all = rules.find((rule) => rule.source === "/:path*");
    const byKey = Object.fromEntries(
      (all?.headers ?? []).map((header) => [header.key, header.value]),
    );
    expect(byKey["Strict-Transport-Security"]).toMatch(/max-age=\d+/);
    expect(byKey["X-Content-Type-Options"]).toBe("nosniff");
    expect(byKey["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(byKey["X-Frame-Options"]).toBe("DENY");
  });
});
