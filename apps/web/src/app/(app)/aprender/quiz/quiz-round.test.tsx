// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { QuizQuestion } from "../../../../server/quiz/bank";
import { QuizRound } from "./quiz-round";

const QUESTIONS: QuizQuestion[] = [
  {
    id: "01-licao-01",
    lesson: "01-licao",
    question: "Pergunta um?",
    options: ["Certa 1", "Errada 1A", "Errada 1B"],
    answer: 0,
    explanation: "Explicação um.",
  },
  {
    id: "01-licao-02",
    lesson: "01-licao",
    question: "Pergunta dois?",
    options: ["Errada 2A", "Certa 2", "Errada 2B"],
    answer: 1,
    explanation: "Explicação dois.",
  },
  {
    id: "02-licao-01",
    lesson: "02-licao",
    question: "Pergunta três?",
    options: ["Errada 3A", "Errada 3B", "Certa 3"],
    answer: 2,
    explanation: "Explicação três.",
  },
];

const TITLES: Record<string, string> = {
  "01-licao": "Primeira lição",
  "02-licao": "Segunda lição",
};

function findQuestionForDisplayedText(): QuizQuestion {
  return QUESTIONS.find((q) => screen.queryByText(q.question) !== null)!;
}

describe("QuizRound (SPEC-80 CA4, CA5, CA6, CA9)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("CA4 e CA9: mostra feedback imediato com aria-live=polite, explicação, desabilita opções e troca o botão", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    render(<QuizRound questions={QUESTIONS} lessonTitles={TITLES} />);

    expect(await screen.findByText(/Pergunta 1 de 3/)).toBeInTheDocument();
    const first = findQuestionForDisplayedText();
    const correctText = first.options[first.answer]!;
    const wrongText = first.options.find((_, i) => i !== first.answer)!;

    // Responde errado na primeira pergunta
    fireEvent.click(screen.getByRole("button", { name: wrongText }));

    const verdict = screen.getByText(
      `Incorreta. A resposta certa é: ${correctText}.`,
    );
    expect(verdict).toBeInTheDocument();
    expect(verdict.closest('[aria-live="polite"]')).not.toBeNull();
    expect(screen.getByText(first.explanation)).toBeInTheDocument();

    for (const option of first.options) {
      expect(screen.getByRole("button", { name: option })).toBeDisabled();
    }
    expect(screen.getByRole("button", { name: wrongText })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    const nextButton = screen.getByRole("button", { name: "Próxima pergunta" });
    fireEvent.click(nextButton);

    // Responde certo na segunda
    expect(screen.getByText(/Pergunta 2 de 3/)).toBeInTheDocument();
    const second = findQuestionForDisplayedText();
    fireEvent.click(
      screen.getByRole("button", { name: second.options[second.answer]! }),
    );
    const correctVerdict = screen.getByText("Correta.");
    expect(correctVerdict).toBeInTheDocument();
    expect(correctVerdict.closest('[aria-live="polite"]')).not.toBeNull();
    expect(screen.getByText(second.explanation)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Próxima pergunta" }));

    // Terceira pergunta mostra "Ver resultado"
    expect(screen.getByText(/Pergunta 3 de 3/)).toBeInTheDocument();
    const third = findQuestionForDisplayedText();
    fireEvent.click(
      screen.getByRole("button", { name: third.options[third.answer]! }),
    );
    expect(
      screen.getByRole("button", { name: "Ver resultado" }),
    ).toBeInTheDocument();
  });

  it("CA5 e CA6: mostra o placar da rodada, link para Aprender e Nova rodada reinicia o contador", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    render(<QuizRound questions={QUESTIONS} lessonTitles={TITLES} />);
    await screen.findByText(/Pergunta 1 de 3/);

    // Responde 2 certas e 1 errada
    for (let step = 0; step < 3; step++) {
      const current = findQuestionForDisplayedText();
      const targetIndex =
        step === 0
          ? (current.answer + 1) % current.options.length
          : current.answer;
      fireEvent.click(
        screen.getByRole("button", { name: current.options[targetIndex]! }),
      );
      fireEvent.click(
        screen.getByRole("button", {
          name: step === 2 ? "Ver resultado" : "Próxima pergunta",
        }),
      );
    }

    expect(screen.getByText("2 de 3 respostas certas.")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Voltar para Aprender" }),
    ).toHaveAttribute("href", "/aprender");

    fireEvent.click(screen.getByRole("button", { name: "Nova rodada" }));
    expect(screen.getByText(/Pergunta 1 de 3/)).toBeInTheDocument();
    expect(screen.queryByText(/respostas certas\./)).toBeNull();
  });

  it("CA5: com pool de 2 perguntas, o total no resultado é 2", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    render(
      <QuizRound questions={QUESTIONS.slice(0, 2)} lessonTitles={TITLES} />,
    );
    await screen.findByText(/Pergunta 1 de 2/);

    for (let step = 0; step < 2; step++) {
      expect(
        screen.getByText(new RegExp(`Pergunta ${step + 1} de 2`)),
      ).toBeInTheDocument();
      const current = findQuestionForDisplayedText();
      fireEvent.click(
        screen.getByRole("button", { name: current.options[current.answer]! }),
      );
      fireEvent.click(
        screen.getByRole("button", {
          name: step === 1 ? "Ver resultado" : "Próxima pergunta",
        }),
      );
    }

    expect(screen.getByText("2 de 2 respostas certas.")).toBeInTheDocument();
  });
});
