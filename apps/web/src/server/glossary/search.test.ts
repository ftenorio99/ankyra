import { describe, expect, it } from "vitest";
import { parseGlossary } from "./glossary";
import { matchesQuery, normalizeForSearch, plainText } from "./search";

const terms = parseGlossary(
  [
    "| **Carteira Âncora** | CDI como base e régua. |",
    "| **Âncora** (bloco) | Tudo que fica parado. |",
    '| **Saúde** (`/api/saude`) | Resposta `{ "ok": true }`. |',
    "| **Termômetro** | Mede **câmbio**. |",
  ].join("\n"),
);
const names = (query: string) =>
  terms.filter((t) => matchesQuery(t, query)).map((t) => t.term);

describe("busca do glossário (SPEC-79 CA5)", () => {
  it("normaliza caixa e acentos", () => {
    expect(normalizeForSearch("ÂNCORA Saúde")).toBe("ancora saude");
  });

  it("plainText junta os trechos sem marcação", () => {
    expect(plainText(terms[3]?.meaning ?? [])).toBe("Mede câmbio.");
  });

  it("`ancora`, `ÂNCORA` e `  âncora  ` acham os mesmos termos", () => {
    const expected = ["Carteira Âncora", "Âncora"].sort();
    for (const query of ["ancora", "ÂNCORA", "  âncora  "]) {
      expect(names(query).sort()).toEqual(expected);
    }
  });

  it("acha pelo significado e pelo complemento", () => {
    expect(names("cdi")).toEqual(["Carteira Âncora"]);
    expect(names("api/saude")).toEqual(["Saúde"]);
    expect(names("camBIO")).toEqual(["Termômetro"]);
  });

  it("busca vazia ou só com espaços acha todos", () => {
    expect(names("")).toHaveLength(4);
    expect(names("   ")).toHaveLength(4);
  });

  it("sem resultado", () => {
    expect(names("xyzw")).toEqual([]);
  });
});
