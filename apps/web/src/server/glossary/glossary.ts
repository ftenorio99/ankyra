import { readFile } from "node:fs/promises";
import path from "node:path";

export type GlossarySegment = {
  kind: "text" | "code" | "strong";
  text: string;
};

export type GlossaryTerm = {
  /** Texto dentro de `**…**` na primeira célula. */
  term: string;
  /** Vazio quando não há complemento. */
  qualifier: GlossarySegment[];
  meaning: GlossarySegment[];
};

/** `next dev`, `next start` e o `vitest` de `@ankyra/web` rodam em `apps/web`. */
export const GLOSSARY_PATH = path.join(
  process.cwd(),
  "..",
  "..",
  "docs",
  "dominio",
  "glossario.md",
);

const collator = new Intl.Collator("pt-BR", { sensitivity: "base" });

/** Divide o texto em trechos: `x` → código, **x** → negrito, o resto → texto. */
function toSegments(text: string): GlossarySegment[] {
  const segments: GlossarySegment[] = [];
  const pattern = /`([^`]+)`|\*\*([^*]+)\*\*/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > last) {
      segments.push({ kind: "text", text: text.slice(last, match.index) });
    }
    if (match[1] !== undefined) {
      segments.push({ kind: "code", text: match[1] });
    } else {
      segments.push({ kind: "strong", text: match[2] ?? "" });
    }
    last = match.index + match[0].length;
  }
  if (last < text.length) {
    segments.push({ kind: "text", text: text.slice(last) });
  }
  return segments;
}

/** Divide uma linha de tabela em células, respeitando `\|` e crases. */
function splitCells(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inCode = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i] as string;
    if (char === "\\" && line[i + 1] === "|") {
      current += "|";
      i++;
    } else if (char === "`") {
      inCode = !inCode;
      current += char;
    } else if (char === "|" && !inCode) {
      cells.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  cells.push(current);
  // A linha começa e termina com `|`: descarta o vazio antes do primeiro e depois do último.
  if (cells[0]?.trim() === "") cells.shift();
  if (cells.length > 0 && cells[cells.length - 1]?.trim() === "") cells.pop();
  return cells.map((cell) => cell.trim());
}

/**
 * Lê a primeira tabela de `docs/dominio/glossario.md` (as linhas `|` entre o
 * título `# Glossário` e o primeiro `## `), já em ordem alfabética pt-BR.
 */
export function parseGlossary(markdown: string): GlossaryTerm[] {
  const terms: GlossaryTerm[] = [];
  for (const raw of markdown.split(/\r?\n/)) {
    if (raw.startsWith("## ")) break;
    const line = raw.trim();
    if (!line.startsWith("|")) continue;
    const cells = splitCells(line);
    if (cells.length < 2) continue;
    const first = /\*\*([^*]+)\*\*/.exec(cells[0] as string);
    if (!first) continue;
    const term = (first[1] as string).trim();
    const qualifierText = (cells[0] as string)
      .slice(first.index + first[0].length)
      .trim();
    terms.push({
      term,
      qualifier: toSegments(qualifierText),
      meaning: toSegments(cells[1] as string),
    });
  }
  // `sort` é estável: empate no termo mantém a ordem do arquivo.
  return terms.sort((a, b) => collator.compare(a.term, b.term));
}

/** Lê o arquivo do glossário; lança se ele não puder ser lido. */
export async function readGlossary(
  file: string = GLOSSARY_PATH,
): Promise<GlossaryTerm[]> {
  return parseGlossary(
    await readFile(/* turbopackIgnore: true */ file, "utf8"),
  );
}
