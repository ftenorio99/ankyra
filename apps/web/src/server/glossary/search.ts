import type { GlossarySegment, GlossaryTerm } from "./glossary";

/** Minúsculas e sem acentos, para comparar sem caixa e sem acentuação. */
export function normalizeForSearch(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

/** Texto puro dos trechos, sem as crases e os asteriscos. */
export function plainText(segments: GlossarySegment[]): string {
  return segments.map((segment) => segment.text).join("");
}

/** A busca é por trecho contínuo; vazia (ou só com espaços) acha todos. */
export function matchesQuery(term: GlossaryTerm, query: string): boolean {
  const needle = normalizeForSearch(query.trim());
  if (needle === "") return true;
  const haystack = normalizeForSearch(
    [term.term, plainText(term.qualifier), plainText(term.meaning)].join(" "),
  );
  return haystack.includes(needle);
}
