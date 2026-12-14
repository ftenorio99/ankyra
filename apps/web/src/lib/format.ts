// Formatação na borda (ADR 0007): o domínio guarda centavos e competências `AAAA-MM`.

import { civilDateInSaoPaulo } from "./civil-date";

const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});
// Até uma casa: 38,1% e 40% (sem ",0" em valor inteiro, como em docs/ux).
const brlWhole = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});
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

/**
 * Centavos → "R$ 5.000" quando é inteiro em reais, e "R$ 5.000,50" com
 * centavos (RN-25: o aporte da frase da Hoje não arredonda dinheiro).
 */
export function formatBRLShort(cents: number): string {
  if (!Number.isInteger(cents)) {
    throw new RangeError(
      `formatBRLShort: esperava centavos inteiros (recebido ${cents})`,
    );
  }
  if (cents % 100 !== 0) return formatBRL(cents);
  return typographicMinus(brlWhole.format(cents / 100).replace(/ /g, " "));
}

/** Variação em pp com duas casas e vírgula: 0.25 → "0,25". */
export function formatPp(value: number): string {
  if (!Number.isFinite(value)) {
    throw new RangeError(`formatPp: esperava um número (recebido ${value})`);
  }
  return value.toFixed(2).replace(".", ",");
}

/** Meta Selic em % ao ano: 14.75 → "14,75%". */
export function formatSelicRate(value: number): string {
  return `${formatPp(value)}%`;
}

/** Mês "3" → "mar", a abreviação de `formatCivilDate`. */
export function monthAbbreviation(month: number): string {
  const name = MONTHS[month - 1];
  if (name === undefined) {
    throw new RangeError(`monthAbbreviation: mês inválido (${month})`);
  }
  return name;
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

/** Data civil "2026-11-22" → "22 de nov 2026". */
export function formatCivilDate(civilDate: string): string {
  const match = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.exec(
    civilDate,
  );
  if (!match) {
    throw new RangeError(
      `formatCivilDate: esperava AAAA-MM-DD (recebido ${civilDate})`,
    );
  }
  return `${Number(match[3])} de ${MONTHS[Number(match[2]) - 1]} ${match[1]}`;
}

/** Instante ISO → data civil em America/Sao_Paulo, como "22 de nov 2026". */
export function formatInstantDate(iso: string): string {
  return formatCivilDate(civilDateInSaoPaulo(new Date(iso)));
}

/**
 * Instante ISO → "DD/MM" no fuso America/Sao_Paulo; "DD/MM/AAAA" quando o ano
 * difere do ano de `now` (no mesmo fuso), para um saldo antigo não parecer recente.
 */
export function formatDayMonth(iso: string, now: Date = new Date()): string {
  const instant = new Date(iso);
  if (Number.isNaN(instant.getTime())) {
    throw new RangeError(`formatDayMonth: instante inválido (${iso})`);
  }
  const [year, month, day] = civilDateInSaoPaulo(instant).split("-");
  const currentYear = civilDateInSaoPaulo(now).slice(0, 4);
  return year === currentYear ? `${day}/${month}` : `${day}/${month}/${year}`;
}

/** Maior valor aceito nos campos de dinheiro: R$ 999.999.999.999,99. */
const MAX_INPUT_CENTS = 99_999_999_999_999;
// Inteiro com milhar por ponto (1.234.567) ou sem separador, e até duas casas.
const BRL_INPUT = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/;

/**
 * Texto digitado no formato brasileiro ("1.234,56", "1234,5", "1234") →
 * centavos inteiros. Devolve `null` para texto vazio, negativo, com mais de
 * duas casas, milhar malformado ou acima de R$ 999.999.999.999,99.
 */
export function parseBRL(text: string): number | null {
  const match = BRL_INPUT.exec(text.trim());
  if (!match) return null;
  const integer = Number(match[1]!.replace(/\./g, ""));
  const fraction = Number((match[2] ?? "").padEnd(2, "0"));
  const cents = integer * 100 + fraction;
  if (!Number.isSafeInteger(cents) || cents > MAX_INPUT_CENTS) return null;
  return cents;
}

/**
 * Data civil "2026-12-20" → "20/12"; "20/12/2027" quando o ano difere do de
 * `today` (data civil). Sem `Date`: vencimentos são datas civis.
 */
export function formatCivilDayMonth(civilDate: string, today?: string): string {
  const match = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.exec(
    civilDate,
  );
  if (!match) {
    throw new RangeError(
      `formatCivilDayMonth: esperava AAAA-MM-DD (recebido ${civilDate})`,
    );
  }
  const short = `${match[3]}/${match[2]}`;
  if (today === undefined || today.slice(0, 4) === match[1]) return short;
  return `${short}/${match[1]}`;
}
