"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PrimaryButton } from "../../../../components";
import type { QuizQuestion } from "../../../../server/quiz/bank";
import styles from "../../screen.module.css";
import quizStyles from "./quiz.module.css";
import { pickRound } from "./round";

type Props = {
  questions: QuizQuestion[];
  lessonTitles: Record<string, string>;
};

/**
 * Rodada do quiz de revisão no cliente: sorteia até 3 perguntas depois da
 * montagem para manter o HTML inicial idêntico entre servidor e navegador.
 */
export function QuizRound({ questions, lessonTitles }: Props) {
  const [round, setRound] = useState<QuizQuestion[] | null>(null);
  const [index, setIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [correctCount, setCorrectCount] = useState(0);
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setRound(pickRound(questions, Math.random));
      setIndex(0);
      setSelectedOption(null);
      setCorrectCount(0);
      setFinished(false);
    });
    return () => {
      active = false;
    };
  }, [questions]);

  function startNewRound() {
    setRound(pickRound(questions, Math.random));
    setIndex(0);
    setSelectedOption(null);
    setCorrectCount(0);
    setFinished(false);
  }

  function chooseOption(optionIndex: number) {
    if (selectedOption !== null || round === null) return;
    const current = round[index];
    if (!current) return;
    setSelectedOption(optionIndex);
    if (optionIndex === current.answer) {
      setCorrectCount((count) => count + 1);
    }
  }

  function advance() {
    if (round === null) return;
    if (index + 1 < round.length) {
      setIndex((i) => i + 1);
      setSelectedOption(null);
      return;
    }
    setFinished(true);
  }

  if (round === null) {
    return (
      <section className={styles.opening}>
        <h1 className={styles.label}>Quiz de revisão</h1>
        <p className={styles.support}>Preparando perguntas…</p>
      </section>
    );
  }

  if (round.length === 0) {
    return (
      <>
        <section className={styles.opening}>
          <h1 className={styles.label}>Quiz de revisão</h1>
          <p className={styles.statement}>
            Marque uma lição como lida para ver as perguntas.
          </p>
        </section>
        <div className={styles.footer}>
          <Link href="/aprender" className={styles.back}>
            Voltar para Aprender
          </Link>
        </div>
      </>
    );
  }

  if (finished) {
    return (
      <>
        <section className={styles.opening}>
          <h1 className={styles.label}>Quiz de revisão</h1>
          <p className={styles.statement}>
            {correctCount} de {round.length} respostas certas.
          </p>
          <div className={quizStyles.actions}>
            <PrimaryButton onClick={startNewRound}>Nova rodada</PrimaryButton>
          </div>
        </section>
        <div className={styles.footer}>
          <Link href="/aprender" className={styles.back}>
            Voltar para Aprender
          </Link>
        </div>
      </>
    );
  }

  const current = round[index]!;
  const answered = selectedOption !== null;
  const isCorrect = selectedOption === current.answer;
  const lessonTitle = lessonTitles[current.lesson];
  const isLast = index + 1 === round.length;

  return (
    <>
      <section className={styles.opening}>
        <h1 className={styles.label}>Quiz de revisão</h1>
        <p className={styles.support}>
          Pergunta {index + 1} de {round.length}
          {lessonTitle ? ` · ${lessonTitle}` : ""}
        </p>
        <p className={styles.statement}>{current.question}</p>

        <div
          className={quizStyles.options}
          role="group"
          aria-label="Opções de resposta"
        >
          {current.options.map((option, optionIndex) => {
            const isSelected = selectedOption === optionIndex;
            const className = isSelected
              ? `${quizStyles.option} ${quizStyles.optionSelected}`
              : quizStyles.option;
            return (
              <button
                key={option}
                type="button"
                className={className}
                aria-pressed={isSelected}
                disabled={answered}
                onClick={() => chooseOption(optionIndex)}
              >
                {option}
              </button>
            );
          })}
        </div>

        <div aria-live="polite">
          {answered ? (
            <div className={quizStyles.feedback}>
              <p className={quizStyles.feedbackVerdict}>
                {isCorrect
                  ? "Correta."
                  : `Incorreta. A resposta certa é: ${current.options[current.answer]}.`}
              </p>
              <p className={quizStyles.feedbackExplanation}>
                {current.explanation}
              </p>
            </div>
          ) : null}
        </div>

        {answered ? (
          <div className={quizStyles.actions}>
            <PrimaryButton onClick={advance}>
              {isLast ? "Ver resultado" : "Próxima pergunta"}
            </PrimaryButton>
          </div>
        ) : null}
      </section>

      <div className={styles.footer}>
        <Link href="/aprender" className={styles.back}>
          Voltar para Aprender
        </Link>
      </div>
    </>
  );
}
