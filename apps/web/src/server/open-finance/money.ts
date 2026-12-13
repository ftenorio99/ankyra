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
  const result = signedCentsFrom(value);
  if (!result.ok && result.reason === "invalid") return result;
  if (result.ok && result.cents === null) return result;
  // Qualquer sinal de menos (inclusive `-0` e negativo com overflow) é recusado.
  const text = typeof value === "number" ? value.toString() : String(value);
  if (text.trim().startsWith("-")) return { ok: false, reason: "negative" };
  return result;
}

/**
 * Como `centsFrom`, mas aceita valor negativo (saldo devedor de conta, SPEC-113),
 * com o mesmo arredondamento "meio para longe de zero", simétrico: `-10.005`
 * dá `-1001`. `-0` vira `0`.
 */
export function signedCentsFrom(value: unknown): CentsResult {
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
  if (!Number.isSafeInteger(cents)) return { ok: false, reason: "overflow" };
  return { ok: true, cents: negative && cents !== 0 ? -cents : cents };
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

/** Valores de uma conta do agregador convertidos para centavos (SPEC-113). */
export type ConvertedAccountMoney = {
  /** `balance`, com sinal: disponível na conta de depósito, fatura no cartão. */
  balanceCents: number | null;
  /** `bankData.closingBalance`, com sinal: saldo contábil; só na conta de depósito. */
  closingBalanceCents: number | null;
  /** `creditData.creditLimit`, nunca negativo; só no cartão. */
  creditLimitCents: number | null;
  /** Algum valor presente não pôde ser convertido, ou a moeda é ausente/inválida. */
  rejected: boolean;
};

/** Campo que não se aplica ao tipo da conta: não é lido nem rejeita. */
const NOT_READ: CentsResult = { ok: true, cents: null };

function nested(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/**
 * Converte os valores de uma conta (depósito ou cartão) com a mesma política de
 * moeda dos investimentos: só BRL explícito vira centavos; estrangeira válida
 * fica com os valores nulos; ausente ou inválida rejeita. Saldos aceitam sinal
 * (cheque especial, fatura com crédito); limite negativo rejeita. Só os campos
 * do tipo da conta são lidos: `closingBalance` na de depósito e `creditLimit` no
 * cartão, para que um campo irrelevante malformado não rejeite a conta.
 */
export function convertAccountMoney(
  resource: {
    balance?: unknown;
    currencyCode?: unknown;
    bankData?: unknown;
    creditData?: unknown;
  },
  kind: "deposit" | "credit_card",
): ConvertedAccountMoney {
  const currency =
    typeof resource.currencyCode === "string"
      ? resource.currencyCode.trim().toUpperCase()
      : "";
  if (currency !== BRL) {
    return {
      balanceCents: null,
      closingBalanceCents: null,
      creditLimitCents: null,
      rejected: !CURRENCY_CODE.test(currency),
    };
  }
  const balance = signedCentsFrom(resource.balance);
  const closing =
    kind === "deposit"
      ? signedCentsFrom(nested(resource.bankData).closingBalance)
      : NOT_READ;
  const limit =
    kind === "credit_card"
      ? centsFrom(nested(resource.creditData).creditLimit)
      : NOT_READ;
  return {
    balanceCents: balance.ok ? balance.cents : null,
    closingBalanceCents: closing.ok ? closing.cents : null,
    creditLimitCents: limit.ok ? limit.cents : null,
    rejected: !balance.ok || !closing.ok || !limit.ok,
  };
}
