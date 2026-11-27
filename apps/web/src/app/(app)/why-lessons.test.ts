import { describe, expect, it } from "vitest";
import { findLesson } from "../../server/lessons/lesson-files";
import { WHY_LESSONS } from "./why-lessons";

describe("lições dos links 'por quê?' (SPEC-81 CA1)", () => {
  it("mapeia as cinco telas para os slugs da spec", () => {
    expect(WHY_LESSONS).toStrictEqual({
      today: "07-operando-a-carteira",
      portfolio: "06-a-carteira-ancora",
      plan: "07-operando-a-carteira",
      signals: "05-regras-de-gestao-testadas",
      evolution: "02-como-testar-sem-se-enganar",
    });
  });

  it.each(Object.entries(WHY_LESSONS))(
    "a lição de %s existe em content/aprender/",
    (_screen, slug) => {
      expect(findLesson(slug)).not.toBeNull();
    },
  );
});
