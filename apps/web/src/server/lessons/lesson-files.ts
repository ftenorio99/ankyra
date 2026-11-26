import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

/** Uma lição de `content/aprender/` (SPEC-78). */
export type Lesson = {
  /** Nome do arquivo sem `.md`. */
  slug: string;
  order: number;
  title: string;
  summary: string;
  /** Markdown sem o bloco de frontmatter. */
  body: string;
};

type ParsedLesson = {
  frontmatter: Record<string, string>;
  body: string;
};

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

/** Separa o frontmatter plano (uma chave por linha) do corpo Markdown. */
export function parseLessonMarkdown(rawContent: string): ParsedLesson {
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

// O app roda com `apps/web` como diretório atual (dev, build, start e testes).
// O build leva os arquivos junto por `outputFileTracingIncludes` (next.config.ts).
const lessonsDir = () =>
  path.join(process.cwd(), "..", "..", "content", "aprender");

function readLesson(directory: string, fileName: string): Lesson {
  const { frontmatter, body } = parseLessonMarkdown(
    readFileSync(path.join(directory, fileName), "utf8"),
  );
  const order = Number(frontmatter.ordem);
  const { titulo: title, resumo: summary } = frontmatter;
  if (!Number.isInteger(order) || !title || !summary) {
    throw new Error(`Lição com frontmatter incompleto: ${fileName}`);
  }
  return {
    slug: fileName.slice(0, -".md".length),
    order,
    title,
    summary,
    body,
  };
}

let cache: readonly Lesson[] | undefined;

function loadLessons(): readonly Lesson[] {
  if (cache === undefined) {
    const directory = lessonsDir();
    cache = readdirSync(directory)
      .filter((fileName) => fileName.endsWith(".md"))
      .map((fileName) => readLesson(directory, fileName))
      .sort((a, b) => a.order - b.order);
  }
  return cache;
}

/** As lições em ordem crescente; os arquivos são lidos uma vez por processo. */
export function listLessons(): Lesson[] {
  return [...loadLessons()];
}

/**
 * A lição deste slug, ou `null`. O valor recebido só é comparado com os nomes
 * dos arquivos lidos: nunca vira caminho de arquivo.
 */
export function findLesson(slug: string): Lesson | null {
  return loadLessons().find((lesson) => lesson.slug === slug) ?? null;
}
