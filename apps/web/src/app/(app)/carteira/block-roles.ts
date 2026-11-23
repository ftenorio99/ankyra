import type { BlockId } from "@ankyra/core";

/** Nome e papel de cada bloco, em uma frase (texto de interface). */
export const BLOCK_TEXT: Readonly<
  Record<BlockId, { name: string; role: string }>
> = {
  anchor: {
    name: "Âncora",
    role: "A base da carteira, que rende perto do CDI.",
  },
  inflation: {
    name: "Inflação",
    role: "Protege o poder de compra com títulos atrelados ao IPCA.",
  },
  brazil: {
    name: "Brasil",
    role: "Ações e prefixados brasileiros, sujeitos ao sinal dos juros.",
  },
  world: {
    name: "Mundo",
    role: "Ações globais, para não depender só do Brasil.",
  },
};

export const BLOCK_ORDER: readonly BlockId[] = [
  "anchor",
  "inflation",
  "brazil",
  "world",
];
