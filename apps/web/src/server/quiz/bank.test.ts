import { describe, expect, it } from "vitest";
import { listLessons } from "../lessons/lesson-files";
import { loadQuizBank, questionsForLessons, type QuizBank } from "./bank";

describe("Banco de perguntas do quiz (SPEC-80 CA1, CA2)", () => {
  it("CA1: content/aprender/quiz.json é válido e cobre as oito lições com ao menos 3 perguntas cada", () => {
    const bank = loadQuizBank();
    const lessons = listLessons();
    const lessonSlugs = new Set(lessons.map((lesson) => lesson.slug));

    expect(lessons).toHaveLength(8);
    expect(bank.questions.length).toBeGreaterThanOrEqual(24);

    const ids = new Set<string>();
    const counts = new Map<string, number>();

    for (const q of bank.questions) {
      expect(ids.has(q.id)).toBe(false);
      ids.add(q.id);
      expect(q.id).toMatch(new RegExp(`^${q.lesson}-\\d{2}$`));
      expect(lessonSlugs.has(q.lesson)).toBe(true);
      expect(q.question.trim().length).toBeGreaterThan(0);
      expect(q.options.length).toBeGreaterThanOrEqual(3);
      expect(q.options.length).toBeLessThanOrEqual(4);
      for (const option of q.options) {
        expect(option.trim().length).toBeGreaterThan(0);
      }
      expect(new Set(q.options).size).toBe(q.options.length);
      expect(Number.isInteger(q.answer)).toBe(true);
      expect(q.answer).toBeGreaterThanOrEqual(0);
      expect(q.answer).toBeLessThan(q.options.length);
      expect(q.explanation.trim().length).toBeGreaterThan(0);

      counts.set(q.lesson, (counts.get(q.lesson) ?? 0) + 1);
    }

    for (const lesson of lessons) {
      expect(counts.get(lesson.slug) ?? 0).toBeGreaterThanOrEqual(3);
    }
  });

  it("CA2: questionsForLessons filtra apenas os slugs informados e ignora desconhecidos ou sem perguntas", () => {
    const bank = loadQuizBank();
    const firstSlug = listLessons()[0]!.slug;
    const secondSlug = listLessons()[1]!.slug;

    const filtered = questionsForLessons(bank, [firstSlug, "99-desconhecida"]);
    expect(filtered.length).toBeGreaterThanOrEqual(3);
    expect(filtered.every((q) => q.lesson === firstSlug)).toBe(true);

    const empty = questionsForLessons(bank, ["99-desconhecida"]);
    expect(empty).toEqual([]);

    const partialBank: QuizBank = {
      questions: bank.questions.filter((q) => q.lesson === firstSlug),
    };
    const withLessonWithoutQuestions = questionsForLessons(partialBank, [
      secondSlug,
    ]);
    expect(withLessonWithoutQuestions).toEqual([]);
  });
});
