import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GLOSSARY_PATH, parseGlossary, readGlossary } from "./glossary";

const real = readFileSync(GLOSSARY_PATH, "utf8");
const terms = parseGlossary(real);
const find = (name: string, qualifier?: string) =>
  terms.find(
    (t) =>
      t.term === name &&
      (qualifier === undefined ||
        t.qualifier.map((s) => s.text).join("") === qualifier),
  );

describe("parseGlossary (SPEC-79)", () => {
  it("CA1: devolve só as linhas de termo da primeira tabela do arquivo real", () => {
    const firstPart = real.split("## Nomes em inglês no código")[0] ?? "";
    const expected = firstPart
      .split("\n")
      .filter((line) => line.startsWith("| **")).length;
    expect(expected).toBeGreaterThan(30);
    expect(terms).toHaveLength(expected);
    for (const name of ["Português", "anchor", "Blocos e classes"]) {
      expect(terms.some((t) => t.term === name)).toBe(false);
    }
  });

  it("CA1: readGlossary lê o arquivo e lança quando ele não existe", async () => {
    expect(await readGlossary()).toEqual(terms);
    await expect(readGlossary("/nao/existe/glossario.md")).rejects.toThrow();
  });

  it("CA2: separa termo, complemento e significado em trechos (arquivo real)", () => {
    expect(find("Âncora", "(bloco)")).toBeDefined();
    const saude = find("Saúde");
    expect(saude?.qualifier).toContainEqual({
      kind: "code",
      text: "/api/saude",
    });
    expect(saude?.meaning).toContainEqual({
      kind: "code",
      text: '{ "ok": true }',
    });
    expect(find("Termômetro")?.qualifier).toEqual([]);
    expect(find("Sinal dos juros")?.meaning).toContainEqual({
      kind: "strong",
      text: "dentro",
    });
  });

  it("CA2: exemplo mínimo", () => {
    const [item] = parseGlossary(
      "# Glossário\n\n| **Âncora** (bloco) | Parte `CDI` e **forte**. |\n",
    );
    expect(item).toEqual({
      term: "Âncora",
      qualifier: [{ kind: "text", text: "(bloco)" }],
      meaning: [
        { kind: "text", text: "Parte " },
        { kind: "code", text: "CDI" },
        { kind: "text", text: " e " },
        { kind: "strong", text: "forte" },
        { kind: "text", text: "." },
      ],
    });
  });

  it("CA3: ignora cabeçalho, separador e linhas malformadas; HTML vira texto", () => {
    const md = [
      "# Glossário",
      "",
      "| Termo | Significado |",
      "| --- | --- |",
      "| **Só uma célula** |",
      "| sem negrito | algo |",
      "| **Bom** | <script>alert(1)</script> |",
      "",
      "## Outra seção",
      "| **Fora** | não entra |",
    ].join("\n");
    const result = parseGlossary(md);
    expect(result.map((t) => t.term)).toEqual(["Bom"]);
    expect(result[0]?.meaning).toEqual([
      { kind: "text", text: "<script>alert(1)</script>" },
    ]);
  });

  it("CA3: sem tabela, lista vazia", () => {
    expect(parseGlossary("# Glossário\n\nsó texto\n")).toEqual([]);
  });

  it("CA4: ordem alfabética pt-BR; empate mantém a ordem do arquivo", () => {
    const md = [
      "| **Ankyra** | a |",
      "| **Âncora** (um) | b |",
      "| **Alvo** | c |",
      "| **Âncora** (dois) | d |",
    ].join("\n");
    const result = parseGlossary(md);
    expect(result.map((t) => t.term)).toEqual([
      "Alvo",
      "Âncora",
      "Âncora",
      "Ankyra",
    ]);
    expect(result[1]?.qualifier[0]?.text).toBe("(um)");
    expect(result[2]?.qualifier[0]?.text).toBe("(dois)");
  });
});
