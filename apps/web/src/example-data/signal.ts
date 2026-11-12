// Sinal dos juros de exemplo: caso S6 de docs/dominio/vetores-de-teste.md
// (último corte da Selic em 17/09/2026; em nov/2026 o bloco Brasil fica dentro).

export const EXAMPLE_SIGNAL = {
  state: "inside" as const,
  headline: "Brasil dentro.",
  reason: "A última mudança da Selic foi um corte, em setembro.",
  conclusion: "Nada a fazer.",
  conclusionRest: "O bloco Brasil fica.",
  simulationLink: "E se o Copom subir em dezembro?",
  rule: [
    "Se o Copom sobe a Selic, o bloco Brasil sai da carteira e o valor vai para a Âncora.",
    "O bloco fica fora no mês da alta e nos dois meses seguintes.",
    "Sem nova alta nesse prazo, ou com um corte, o bloco volta.",
  ],
  recent: [
    { label: "Reunião de 15 e 16 de set 2026", value: "corte" },
    { label: "Reunião de 3 e 4 de nov 2026", value: "manutenção" },
  ],
  nextMeeting: "8 e 9 de dez 2026",
};
