/**
 * Conversão decimal-exata dos valores monetários do agregador (Pluggy) para
 * centavos inteiros (ADR 0007). A API devolve os valores como números; a
 * conversão usa a representação decimal (via `toString`) e arredonda a fração
 * de centavo "para longe de zero", a mesma política de `packages/core` —
 * sem passar por ponto flutuante, para `1.005` virar `101` e não `100`.
 */

/** Resultado da conversão de um campo monetário. */
export type CentsResult =
  | { ok: true; cents: number | null } // `null` = campo ausente
  | { ok: false; reason: "negative" | "overflow" | "invalid" };

/**
 * Converte um valor monetário (número ou texto decimal) em centavos inteiros.
 * Ausente (`null`/`undefined`/texto vazio) é `ok` com `cents: null`; valor
 * negativo, overflow de centavos ou texto não numérico (inclusive `"-"`, `"."`
 * e `"-."`) é `ok: false` para o chamador rejeitar e contar — nunca omitir em
 * silêncio.
 */
export function centsFrom(value: unknown): CentsResult {
  if (value === null || value === undefined) return { ok: true, cents: null };
  const text =
    typeof value === "number" ? value.toString() : String(value).trim();
  if (text === "") return { ok: true, cents: null };
  const negative = text.startsWith("-");
  const body = negative ? text.slice(1) : text;
  if (!/^\d+(\.\d+)?$/.test(body)) return { ok: false, reason: "invalid" };
  const [intPart = "0", fracPartRaw = ""] = body.split(".");
  // Três casas bastam: a terceira decide o arredondamento do centavo.
  const frac = fracPartRaw.padEnd(3, "0");
  const head = Number(frac.slice(0, 2));
  const third = frac.charCodeAt(2);
  let cents = Number(intPart) * 100 + head;
  if (third >= 0x35 /* '5' */) cents += 1; // metade ou mais: para longe de zero
  const result = negative ? -cents : cents;
  if (negative) return { ok: false, reason: "negative" };
  if (!Number.isSafeInteger(result)) return { ok: false, reason: "overflow" };
  return { ok: true, cents: result };
}

/** `balance_cents` e `amount_original_cents` convertidos de um recurso Pluggy. */
export type ConvertedMoney = {
  balanceCents: number | null;
  amountOriginalCents: number | null;
  /** Algum valor presente não pôde ser convertido, ou a moeda é ausente/inválida. */
  rejected: boolean;
};

const BRL = "BRL";
// Código ISO 4217 (três letras maiúsculas). Qualquer outra forma é inválida.
const CURRENCY_CODE = /^[A-Z]{3}$/;

/**
 * Converte os campos monetários de um investimento do agregador. Política
 * conservadora (RNF-03): só BRL explícito é convertido para centavos; uma moeda
 * estrangeira válida é preservada pelo `currencyCode` com os valores nulos; moeda
 * ausente ou inválida é rejeitada — nunca assumida como BRL, para uma instituição
 * brasileira poder entregar ativos em moeda estrangeira sem falso sucesso.
 */
export function convertInvestmentMoney(resource: {
  balance?: unknown;
  amountOriginal?: unknown;
  currencyCode?: unknown;
}): ConvertedMoney {
  const currency =
    typeof resource.currencyCode === "string"
      ? resource.currencyCode.trim().toUpperCase()
      : "";
  if (currency !== BRL) {
    // Moeda ausente ou inválida → rejeitada e contada; estrangeira válida →
    // preservada sem conversão.
    return {
      balanceCents: null,
      amountOriginalCents: null,
      rejected: !CURRENCY_CODE.test(currency),
    };
  }
  const balance = centsFrom(resource.balance);
  const amount = centsFrom(resource.amountOriginal);
  return {
    balanceCents: balance.ok ? balance.cents : null,
    amountOriginalCents: amount.ok ? amount.cents : null,
    rejected: !balance.ok || !amount.ok,
  };
}
