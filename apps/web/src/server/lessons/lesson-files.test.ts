import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { findLesson, listLessons } from "./lesson-files";

const LESSONS_DIR = path.resolve(
  import.meta.dirname,
  "../../../../../content/aprender",
);

describe("lições de content/aprender (SPEC-78 CA1)", () => {
  it("devolve as 8 lições em ordem, com o slug do nome do arquivo", () => {
    const files = fs
      .readdirSync(LESSONS_DIR)
      .filter((file) => file.endsWith(".md"))
      .sort();
    const lessons = listLessons();
    expect(lessons).toHaveLength(8);
    expect(lessons.map((lesson) => lesson.order)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8,
    ]);
    expect(lessons.map((lesson) => `${lesson.slug}.md`)).toEqual(files);
  });

  it("traz título e resumo do frontmatter e o corpo sem ele", () => {
    const [first] = listLessons();
    expect(first?.title).toBe("O desafio do investidor brasileiro");
    for (const lesson of listLessons()) {
      const raw = fs.readFileSync(
        path.join(LESSONS_DIR, `${lesson.slug}.md`),
        "utf8",
      );
      expect(raw).toContain(`titulo: "${lesson.title}"`);
      expect(raw).toContain(`resumo: "${lesson.summary}"`);
      expect(raw.endsWith(lesson.body)).toBe(true);
      expect(lesson.body).not.toMatch(/^---|^ordem:|^titulo:|^resumo:/m);
    }
  });

  it("acha a lição pelo slug", () => {
    expect(findLesson("06-a-carteira-ancora")?.title).toBe("A Carteira Âncora");
  });

  it.each([
    "",
    "../x",
    "../aprender/06-a-carteira-ancora",
    "01-o-desafio-do-investidor-brasileiro.md",
    "<script>alert(1)</script>",
    "09-nao-existe",
  ])("devolve null para o slug desconhecido %j", (slug) => {
    expect(findLesson(slug)).toBeNull();
  });
});
