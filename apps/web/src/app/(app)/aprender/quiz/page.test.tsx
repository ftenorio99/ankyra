// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { listLessons } from "../../../../server/lessons/lesson-files";
import { buildLessonsOverview } from "../../../../server/lessons/progress";
import { loadSessionLessons } from "../../../../server/lessons/session-lessons";
import type { QuizQuestion } from "../../../../server/quiz/bank";
import QuizPage from "./page";

vi.mock("../../../../server/lessons/session-lessons", () => ({
  loadSessionLessons: vi.fn(),
}));

const receivedPools: QuizQuestion[][] = [];

vi.mock("./quiz-round", () => ({
  QuizRound: ({ questions }: { questions: QuizQuestion[] }) => {
    receivedPools.push(questions);
    return <div data-testid="quiz-round">{questions.length}</div>;
  },
}));

const lessons = listLessons();

describe("QuizPage (SPEC-80 CA7)", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    receivedPools.length = 0;
  });

  it("CA7: com lições 1 e 2 marcadas, chama loadSessionLessons uma vez e filtra só 01- e 02-", async () => {
    const reads = lessons.slice(0, 2).map((lesson) => ({
      slug: lesson.slug,
      readAt: new Date("2026-11-26T12:00:00Z"),
    }));
    vi.mocked(loadSessionLessons).mockResolvedValue(
      buildLessonsOverview(lessons, reads),
    );

    render(await QuizPage());

    expect(loadSessionLessons).toHaveBeenCalledTimes(1);
    expect(receivedPools).toHaveLength(1);
    const pool = receivedPools[0]!;
    expect(pool.length).toBeGreaterThanOrEqual(6);
    expect(
      pool.every(
        (q) => q.lesson === lessons[0]!.slug || q.lesson === lessons[1]!.slug,
      ),
    ).toBe(true);
  });

  it("CA7: sem nenhuma lição lida, renderiza sem-licoes e nenhuma pergunta", async () => {
    vi.mocked(loadSessionLessons).mockResolvedValue(
      buildLessonsOverview(lessons, []),
    );

    render(await QuizPage());

    expect(loadSessionLessons).toHaveBeenCalledTimes(1);
    expect(receivedPools).toHaveLength(0);
    expect(
      screen.getByText("Marque uma lição como lida para ver as perguntas."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Voltar para Aprender" }),
    ).toHaveAttribute("href", "/aprender");
    expect(screen.queryByRole("button")).toBeNull();
  });
});
