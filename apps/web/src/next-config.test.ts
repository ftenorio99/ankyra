import { describe, expect, it } from "vitest";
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
