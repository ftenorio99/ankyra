/**
 * Conversão decimal-exata dos valores monetários do agregador (Pluggy) para
 * centavos inteiros (ADR 0007). A API devolve os valores como números; a
 * conversão usa a representação decimal (via `toString`) e arredonda a fração
 * de centavo "para longe de zero", a mesma política de `packages/core` —
 * sem passar por ponto flutuante, para `1.005` virar `101` e não `100`.
 */

/**
 * Converte um valor monetário (número ou texto decimal) em centavos inteiros.
 * Devolve `null` para ausente ou não numérico (inclui notação científica), que
 * o chamador trata como "não convertido". Preserva o sinal: um valor negativo
 * volta negativo, e cabe ao chamador rejeitá-lo.
 */
export function toCents(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const text =
    typeof value === "number" ? value.toString() : String(value).trim();
  if (text === "" || text === "-" || text === "." || text === "-.") return null;
  const negative = text.startsWith("-");
  const body = negative ? text.slice(1) : text;
  if (!/^\d+(\.\d+)?$/.test(body)) return null; // só decimais simples
  const [intPart = "0", fracPartRaw = ""] = body.split(".");
  // Três casas bastam: a terceira decide o arredondamento do centavo.
  const frac = fracPartRaw.padEnd(3, "0");
  const head = Number(frac.slice(0, 2));
  const third = frac.charCodeAt(2);
  let cents = Number(intPart) * 100 + head;
  if (third >= 0x35 /* '5' */) cents += 1; // metade ou mais: para longe de zero
  const result = negative ? -cents : cents;
  if (!Number.isSafeInteger(result)) return null; // overflow de centavos
  return result;
}

/** `balance_cents` e `amount_original_cents` convertidos de um recurso Pluggy. */
export type ConvertedMoney = {
  balanceCents: number | null;
  amountOriginalCents: number | null;
};

const BRL = "BRL";

/**
 * Converte os campos monetários de um investimento do agregador. Só moeda BRL
 * (ou ausente, assumida BRL) é convertida; outra moeda fica com os valores
 * nulos e o `currencyCode` preservado.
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
  if (currency !== "" && currency !== BRL) {
    return { balanceCents: null, amountOriginalCents: null };
  }
  return {
    balanceCents: toCents(resource.balance),
    amountOriginalCents: toCents(resource.amountOriginal),
  };
}
