import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const LESSONS_DIR = path.resolve(
  import.meta.dirname,
  "../../../../content/aprender",
);

const EXPECTED_LESSONS = [
  {
    order: 1,
    fileName: "01-o-desafio-do-investidor-brasileiro.md",
    title: "O desafio do investidor brasileiro",
  },
  {
    order: 2,
    fileName: "02-como-testar-sem-se-enganar.md",
    title: "Como testar sem se enganar",
  },
  {
    order: 3,
    fileName: "03-diversificar-so-no-brasil-nao-basta.md",
    title: "Diversificar só no Brasil não basta",
  },
  {
    order: 4,
    fileName: "04-cenarios-macro-na-pratica.md",
    title: "Cenários macro na prática",
  },
  {
    order: 5,
    fileName: "05-regras-de-gestao-testadas.md",
    title: "Regras de gestão testadas",
  },
  {
    order: 6,
    fileName: "06-a-carteira-ancora.md",
    title: "A Carteira Âncora",
  },
  {
    order: 7,
    fileName: "07-operando-a-carteira.md",
    title: "Operando a carteira",
  },
  {
    order: 8,
    fileName: "08-exercicios-praticos.md",
    title: "Exercícios práticos",
  },
] as const;

interface ParsedLesson {
  frontmatter: Record<string, string>;
  body: string;
}

function unquoteYamlString(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function parseLessonMarkdown(rawContent: string): ParsedLesson {
  const normalized = rawContent.replace(/\r\n/g, "\n");
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) {
    throw new Error("Frontmatter YAML ausente ou malformado.");
  }

  const rawFrontmatter = match[1] ?? "";
  const body = match[2] ?? "";
  const frontmatter: Record<string, string> = {};

  for (const line of rawFrontmatter.split("\n")) {
    if (!line.trim()) continue;
    const colonIndex = line.indexOf(":");
    if (colonIndex === -1) {
      throw new Error(`Linha de frontmatter inválida: ${line}`);
    }
    const key = line.slice(0, colonIndex).trim();
    const value = unquoteYamlString(line.slice(colonIndex + 1));
    frontmatter[key] = value;
  }

  return { frontmatter, body };
}

describe("content/aprender: contrato das oito lições em Markdown", () => {
  it("CA1: existem exatamente os 8 arquivos esperados em content/aprender/", () => {
    const files = fs.readdirSync(LESSONS_DIR).sort();
    expect(files).toEqual(EXPECTED_LESSONS.map((lesson) => lesson.fileName));
  });

  it("CA2: cada arquivo possui frontmatter YAML válido com ordem, titulo e resumo dentro do contrato", () => {
    const seenOrders = new Set<number>();

    for (const expected of EXPECTED_LESSONS) {
      const content = fs.readFileSync(
        path.join(LESSONS_DIR, expected.fileName),
        "utf8",
      );
      const { frontmatter } = parseLessonMarkdown(content);

      expect(Object.keys(frontmatter).sort()).toEqual([
        "ordem",
        "resumo",
        "titulo",
      ]);

      const parsedOrder = Number(frontmatter.ordem);
      expect(Number.isInteger(parsedOrder)).toBe(true);
      expect(parsedOrder).toBe(expected.order);
      expect(seenOrders.has(parsedOrder)).toBe(false);
      seenOrders.add(parsedOrder);

      expect(frontmatter.titulo).toBe(expected.title);

      const summary = frontmatter.resumo ?? "";
      expect(summary.length).toBeGreaterThan(0);
      expect(summary.length).toBeLessThanOrEqual(140);
      expect(summary).not.toMatch(/[\r\n]/);
    }

    expect(seenOrders.size).toBe(8);
  });

  it("CA3: cada arquivo possui corpo não vazio, sem H1 inicial e sem figuras", () => {
    for (const expected of EXPECTED_LESSONS) {
      const content = fs.readFileSync(
        path.join(LESSONS_DIR, expected.fileName),
        "utf8",
      );
      const { body } = parseLessonMarkdown(content);
      const trimmedBody = body.trim();

      expect(trimmedBody.length).toBeGreaterThan(0);
      expect(trimmedBody).not.toMatch(/^#\s+/);
      expect(trimmedBody).not.toContain("![");
      expect(trimmedBody).not.toMatch(/<img\b/i);
      expect(trimmedBody).not.toMatch(/<svg\b/i);
      expect(trimmedBody).not.toMatch(/```mermaid\b/i);
    }
  });
});
