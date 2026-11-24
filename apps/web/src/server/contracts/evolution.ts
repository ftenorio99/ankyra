import type { Competence } from "@ankyra/core";

/** Um mês das séries em base 100 da evolução. */
export type EvolutionPoint = {
  /** `AAAA-MM`; o primeiro ponto é o mês anterior ao `tracking_start`. */
  month: Competence;
  /** 100 × cota teórica da metodologia (RN-16). */
  theoretical: number;
  /** Base 100 do CDI. */
  cdi: number;
  /** Base 100 de 92% do CDI (LCI). */
  lci: number;
};

/**
 * Dados da tela Evolução (`GET /api/evolucao`, SPEC-52): a janela de avaliação
 * e as séries que não dependem do usuário. A cota real é da issue #53.
 */
export type EvolutionView = {
  /** Mês da janela de 36 (RN-18); `null` antes do início da janela. */
  window: {
    month: number;
    of: 36;
    start: Competence;
    end: Competence;
  } | null;
  /** Último mês com retornos completos; `null` quando só há o ponto-base. */
  through: Competence | null;
  /** Sempre traz o ponto-base (100) em `tracking_start − 1`. */
  points: EvolutionPoint[];
};
