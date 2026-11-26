import { describe, expect, it } from "vitest";
import type { QuizQuestion } from "../../../../server/quiz/bank";
import { pickRound } from "./round";

function makeQuestion(index: number): QuizQuestion {
  return {
    id: `01-teste-0${index}`,
    lesson: "01-teste",
    question: `Pergunta ${index}?`,
    options: ["A", "B", "C"],
    answer: 0,
    explanation: `Explicação ${index}.`,
  };
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

describe("Sorteio da rodada do quiz (SPEC-80 CA3)", () => {
  const pool = [1, 2, 3, 4, 5, 6].map(makeQuestion);

  it("CA3: devolve no máximo 3 perguntas distintas sem alterar o pool", () => {
    const snapshot = [...pool];
    const round = pickRound(pool, seededRandom(42));

    expect(round).toHaveLength(3);
    expect(new Set(round.map((q) => q.id)).size).toBe(3);
    expect(pool).toEqual(snapshot);
  });

  it("CA3: com pool menor que 3 devolve todas e com pool vazio devolve []", () => {
    const smallPool = pool.slice(0, 2);
    const smallRound = pickRound(smallPool, seededRandom(7));
    expect(smallRound).toHaveLength(2);
    expect(new Set(smallRound.map((q) => q.id))).toEqual(
      new Set(smallPool.map((q) => q.id)),
    );

    expect(pickRound([], seededRandom(7))).toEqual([]);
  });

  it("CA3: com o mesmo random devolve exatamente a mesma rodada", () => {
    const first = pickRound(pool, seededRandom(123));
    const second = pickRound(pool, seededRandom(123));
    expect(first).toEqual(second);
  });
});
