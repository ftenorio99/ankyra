import type { QuizQuestion } from "../../../../server/quiz/bank";

/**
 * Sorteia até `size` perguntas distintas do `pool` sem alterar o array original,
 * usando Fisher-Yates com o gerador `random` injetado.
 */
export function pickRound(
  pool: readonly QuizQuestion[],
  random: () => number,
  size = 3,
): QuizQuestion[] {
  if (pool.length === 0 || size <= 0) {
    return [];
  }
  const copy = [...pool];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy.slice(0, size);
}
