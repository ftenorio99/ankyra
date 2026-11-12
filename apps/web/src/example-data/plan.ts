// Plano de exemplo: vetor V2 de docs/dominio/vetores-de-teste.md (aporte de R$ 5.000,
// sinal dentro, mês de aporte), já com a ordem mínima e o múltiplo de RN-09.

export const EXAMPLE_CONTRIBUTION_CENTS = 500_000;

export type ExampleOrder = {
  vehicle: string;
  side: "Comprar" | "Vender";
  block: string;
  valueCents: number;
};

export const EXAMPLE_ORDERS: ExampleOrder[] = [
  {
    vehicle: "LCI/LCA ou Tesouro Selic",
    side: "Comprar",
    block: "Âncora",
    valueCents: 269_000,
  },
  { vehicle: "BOVA11", side: "Comprar", block: "Brasil", valueCents: 186_000 },
  { vehicle: "IRFM11", side: "Comprar", block: "Brasil", valueCents: 45_000 },
];

export const EXAMPLE_PLAN = {
  conclusion: "Aplicar R$ 5.000. Nenhuma venda.",
  support: "Mês de aporte: o valor vai para os blocos abaixo do alvo.",
  mode: "contribution" as const,
  modeSentence:
    "Só aportar: compra o que está abaixo do alvo, sem vender nada. É o modo da regra neste mês.",
  ordersNote:
    "IB5M11 e WRLD11 estão acima do alvo. Valores abaixo de R$ 100 foram somados à Âncora.",
  nextRebalance: "no fechamento de dezembro",
};
