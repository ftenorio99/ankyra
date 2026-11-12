// Carteira de exemplo de docs/dominio/vetores-de-teste.md. Fictícia; valores em centavos.
// São constantes de demonstração: nada aqui é calculado por regra (story 1.4).

export const EXAMPLE_COMPETENCE = "2026-11";

export const EXAMPLE_TOTAL_CENTS = 47_200_000;

export type ExampleAsset = {
  code: string;
  description: string;
  valueCents: number;
  /** Peso do ativo na carteira, em %. */
  weightPercent: number;
};

export type ExampleBlock = {
  id: "anchor" | "inflation" | "brazil" | "world";
  name: string;
  /** Papel do bloco, em uma frase. */
  role: string;
  valueCents: number;
  currentPercent: number;
  targetPercent: number;
  /** Desvio em relação ao alvo, como na tabela de RN-11 dos vetores. */
  deviation: string;
  assets: ExampleAsset[];
};

export const EXAMPLE_BLOCKS: ExampleBlock[] = [
  {
    id: "anchor",
    name: "Âncora",
    role: "A base da carteira, que rende perto do CDI.",
    valueCents: 18_000_000,
    currentPercent: 38.1,
    targetPercent: 40,
    deviation: "−1,9 pp",
    assets: [
      {
        code: "LCI/LCA",
        description: "Letras de crédito",
        valueCents: 12_000_000,
        weightPercent: 25.4,
      },
      {
        code: "Tesouro Selic",
        description: "Título público pós-fixado",
        valueCents: 6_000_000,
        weightPercent: 12.7,
      },
    ],
  },
  {
    id: "inflation",
    name: "Inflação",
    role: "Protege o poder de compra com títulos atrelados ao IPCA.",
    valueCents: 9_500_000,
    currentPercent: 20.1,
    targetPercent: 20,
    deviation: "no alvo",
    assets: [
      {
        code: "B5P211",
        description: "IMA-B 5",
        valueCents: 9_500_000,
        weightPercent: 20.1,
      },
    ],
  },
  {
    id: "brazil",
    name: "Brasil",
    role: "Ações e prefixados brasileiros, sujeitos ao sinal dos juros.",
    valueCents: 8_700_000,
    currentPercent: 18.4,
    targetPercent: 20,
    deviation: "−1,6 pp",
    assets: [
      {
        code: "BOVA11",
        description: "Ibovespa",
        valueCents: 4_000_000,
        weightPercent: 8.5,
      },
      {
        code: "IB5M11",
        description: "IMA-B 5+",
        valueCents: 2_500_000,
        weightPercent: 5.3,
      },
      {
        code: "IRFM11",
        description: "IRF-M",
        valueCents: 2_200_000,
        weightPercent: 4.7,
      },
    ],
  },
  {
    id: "world",
    name: "Mundo",
    role: "Ações globais, para não depender só do Brasil.",
    valueCents: 11_000_000,
    currentPercent: 23.3,
    targetPercent: 20,
    deviation: "+3,3 pp",
    assets: [
      {
        code: "WRLD11",
        description: "Ações globais",
        valueCents: 11_000_000,
        weightPercent: 23.3,
      },
    ],
  },
];

/** Janela de acompanhamento (RN-18): novembro de 2026 é o mês 1. */
export const EXAMPLE_WINDOW = { month: 1, of: 36, judgement: "nov 2029" };
