/** Telas de decisão, que mostram o link "por quê?" (SPEC-81). */
export type WhyScreen =
  "today" | "portfolio" | "plan" | "signals" | "evolution";

/** A lição de `content/aprender/` que explica a regra de cada tela. */
export const WHY_LESSONS: Record<WhyScreen, string> = {
  today: "07-operando-a-carteira",
  portfolio: "06-a-carteira-ancora",
  plan: "07-operando-a-carteira",
  signals: "05-regras-de-gestao-testadas",
  evolution: "02-como-testar-sem-se-enganar",
};
