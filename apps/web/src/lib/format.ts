// Formatação na borda (ADR 0007): o domínio guarda centavos e competências `AAAA-MM`.

const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});
// Até uma casa: 38,1% e 40% (sem ",0" em valor inteiro, como em docs/ux).
const percent = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 1,
});
const MONTHS = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
];

// Sinal de menos tipográfico, como pede docs/produto/linguagem-e-avisos.md.
const typographicMinus = (text: string) => text.replace(/^-/, "−");

/** Centavos inteiros → "R$ 1.234,56". */
export function formatBRL(cents: number): string {
  if (!Number.isInteger(cents)) {
    throw new RangeError(
      `formatBRL: esperava centavos inteiros (recebido ${cents})`,
    );
  }
  // O Intl separa "R$" do número com espaço sem quebra; o texto da interface usa espaço comum.
  return typographicMinus(brl.format(cents / 100).replace(/ /g, " "));
}

/** Percentual (38.1) → "38,1%"; inteiro (40) → "40%". */
export function formatPercent(value: number): string {
  if (!Number.isFinite(value)) {
    throw new RangeError(
      `formatPercent: esperava um número (recebido ${value})`,
    );
  }
  return `${typographicMinus(percent.format(value))}%`;
}

/** Competência "2026-11" → "nov 2026". */
export function formatCompetence(yyyymm: string): string {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(yyyymm);
  if (!match) {
    throw new RangeError(
      `formatCompetence: esperava AAAA-MM (recebido ${yyyymm})`,
    );
  }
  return `${MONTHS[Number(match[2]) - 1]} ${match[1]}`;
}
