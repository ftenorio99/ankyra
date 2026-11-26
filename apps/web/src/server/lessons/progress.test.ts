import { describe, expect, it } from "vitest";
import { listLessons } from "./lesson-files";
import { computeProgress } from "./progress";

const lessons = listLessons();
const slugs = lessons.map((lesson) => lesson.slug);

describe("progresso de leitura (SPEC-78 CA3)", () => {
  it("sem nenhuma lida dá 0 de 8", () => {
    expect(computeProgress(lessons, [])).toEqual({ readCount: 0, total: 8 });
  });

  it("com todas lidas dá 8 de 8", () => {
    expect(computeProgress(lessons, slugs)).toEqual({ readCount: 8, total: 8 });
  });

  it("ignora a marca de um slug que não existe nos arquivos", () => {
    const read = [...slugs.slice(0, 2), "09-arquivo-removido"];
    expect(computeProgress(lessons, read)).toEqual({ readCount: 2, total: 8 });
  });
});
