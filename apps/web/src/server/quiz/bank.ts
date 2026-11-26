import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { listLessons } from "../lessons/lesson-files";

/** Uma pergunta do banco do quiz (`content/aprender/quiz.json`). */
export type QuizQuestion = {
  id: string;
  lesson: string;
  question: string;
  options: string[];
  answer: number;
  explanation: string;
};

export type QuizBank = {
  questions: QuizQuestion[];
};

const quizQuestionSchema = z
  .strictObject({
    id: z.string().trim().min(1),
    lesson: z.string().trim().min(1),
    question: z.string().trim().min(1),
    options: z.array(z.string().trim().min(1)).min(3).max(4),
    answer: z.number().int().min(0),
    explanation: z.string().trim().min(1),
  })
  .superRefine((item, ctx) => {
    if (item.answer >= item.options.length) {
      ctx.addIssue({
        code: "custom",
        path: ["answer"],
        message: "Índice de resposta fora das opções disponíveis.",
      });
    }
    if (new Set(item.options).size !== item.options.length) {
      ctx.addIssue({
        code: "custom",
        path: ["options"],
        message: "Opções da pergunta devem ser distintas.",
      });
    }
    if (!new RegExp(`^${item.lesson}-\\d{2}$`).test(item.id)) {
      ctx.addIssue({
        code: "custom",
        path: ["id"],
        message: "O id da pergunta deve seguir o formato <slug>-<nn>.",
      });
    }
  });

export const quizBankSchema = z
  .strictObject({
    questions: z.array(quizQuestionSchema),
  })
  .superRefine((bank, ctx) => {
    const seenIds = new Set<string>();
    for (let i = 0; i < bank.questions.length; i++) {
      const q = bank.questions[i]!;
      if (seenIds.has(q.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["questions", i, "id"],
          message: `Id duplicado no banco do quiz: ${q.id}`,
        });
      }
      seenIds.add(q.id);
    }
  });

const quizBankPath = () =>
  path.join(process.cwd(), "..", "..", "content", "aprender", "quiz.json");

let cache: QuizBank | undefined;

/**
 * Lê e valida `content/aprender/quiz.json` uma vez por processo, conferindo
 * que todas as perguntas pertencem a lições existentes e que cada lição tem
 * ao menos três perguntas.
 */
export function loadQuizBank(): QuizBank {
  if (cache === undefined) {
    const raw = JSON.parse(readFileSync(quizBankPath(), "utf8")) as unknown;
    const parsed = quizBankSchema.parse(raw);

    const lessons = listLessons();
    const validSlugs = new Set(lessons.map((lesson) => lesson.slug));
    const counts = new Map<string, number>();

    for (const question of parsed.questions) {
      if (!validSlugs.has(question.lesson)) {
        throw new Error(
          `Pergunta ${question.id} referencia lição desconhecida: ${question.lesson}`,
        );
      }
      counts.set(question.lesson, (counts.get(question.lesson) ?? 0) + 1);
    }

    for (const lesson of lessons) {
      if ((counts.get(lesson.slug) ?? 0) < 3) {
        throw new Error(
          `A lição ${lesson.slug} precisa ter ao menos 3 perguntas no quiz.`,
        );
      }
    }

    cache = parsed;
  }
  return cache;
}

/**
 * Devolve só as perguntas das lições cujos slugs estão em `slugs`, na ordem
 * do banco. Slugs desconhecidos ou sem perguntas são ignorados.
 */
export function questionsForLessons(
  bank: QuizBank,
  slugs: Iterable<string>,
): QuizQuestion[] {
  const allowed = new Set(slugs);
  return bank.questions.filter((question) => allowed.has(question.lesson));
}
