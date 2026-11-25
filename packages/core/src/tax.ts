/**
 * Estimativa de imposto de uma venda (RN-15), só informativa: não muda ordem
 * nem plano. Função pura, com o dinheiro calculado em inteiros (`BigInt`).
 */
import { type Cents, assertCents } from "./money";
import { isExemptCode, isTickerCode } from "./positions";

export type TaxTreatment = "etf" | "exempt" | "not-calculated";

export interface TaxPosition {
  code: string;
  valueCents: Cents;
  /** Inteiro ≥ 1; `null` quando não informada. */
  quantity: number | null;
  /** Preço médio por cota, ≥ 1; `null` quando não informado. */
  averagePriceCents: Cents | null;
}

export interface SaleTaxEstimate {
  /** `null` = nenhuma parte da venda pôde ser estimada. */
  estimatedCents: Cents | null;
  exemptCents: Cents;
  notCalculatedCents: Cents;
  missingData: { code: string; missing: ("quantity" | "averagePrice")[] }[];
}

/** Alíquota sobre o ganho na venda de ETF, em percentual (RN-15). */
const ETF_TAX_PERCENT = 15n;

/** RN-15: o tratamento vem só do código, nunca da classe da posição. */
export function taxTreatment(code: string): TaxTreatment {
  if (typeof code !== "string") {
    throw new RangeError("código de posição inválido");
  }
  if (isTickerCode(code)) return "etf";
  if (isExemptCode(code)) return "exempt";
  return "not-calculated";
}

// As mensagens não repetem código nem valor: são dados financeiros do usuário.
function assertTaxPosition(position: TaxPosition, index: number): void {
  const label = `posição ${index + 1}`;
  if (typeof position !== "object" || position === null) {
    throw new RangeError(`${label} inválida`);
  }
  const { code, valueCents, quantity, averagePriceCents } = position;
  if (typeof code !== "string") {
    throw new RangeError(`${label} sem código`);
  }
  if (!Number.isSafeInteger(valueCents) || valueCents < 0) {
    throw new RangeError(`${label} com valor inválido`);
  }
  if (quantity !== null && !(Number.isSafeInteger(quantity) && quantity >= 1)) {
    throw new RangeError(`${label} com quantidade inválida`);
  }
  if (
    averagePriceCents !== null &&
    !(Number.isSafeInteger(averagePriceCents) && averagePriceCents >= 1)
  ) {
    throw new RangeError(`${label} com preço médio inválido`);
  }
}

/**
 * Reparte a venda na proporção do valor de cada posição, pelo maior resto: as
 * partes somam exatamente a venda; no empate, o centavo vai à que vem antes.
 * `total` (a soma dos valores) precisa ser maior que zero.
 */
function splitSale(
  sale: bigint,
  values: readonly bigint[],
  total: bigint,
): bigint[] {
  const shares = values.map((value) => (sale * value) / total);
  let leftover = shares.reduce((rest, share) => rest - share, sale);
  // A ordenação é estável: restos iguais mantêm a ordem da lista.
  const byRemainder = values
    .map((value, index) => ({ index, remainder: (sale * value) % total }))
    .sort((a, b) =>
      a.remainder === b.remainder ? 0 : a.remainder > b.remainder ? -1 : 1,
    );
  for (const { index } of byRemainder) {
    if (leftover === 0n) break;
    shares[index]! += 1n;
    leftover -= 1n;
  }
  return shares;
}

/**
 * 15% de `share × (value − averagePrice × quantity) / value`, ao centavo e com
 * empate para cima (o ganho é positivo aqui). Perda ou preço igual ao médio: 0.
 */
function etfTax(
  share: bigint,
  value: bigint,
  quantity: bigint,
  averagePrice: bigint,
): bigint {
  const gain = value - averagePrice * quantity;
  if (gain <= 0n) return 0n;
  const numerator = ETF_TAX_PERCENT * share * gain;
  const denominator = 100n * value;
  return (2n * numerator + denominator) / (2n * denominator);
}

function toCents(value: bigint): Cents {
  const cents = Number(value);
  assertCents(cents);
  return cents;
}

/**
 * RN-15: estima o imposto da venda de uma classe, dividida entre as posições
 * dela na proporção do valor. Uma parte pode passar do valor da posição quando
 * o lote (RN-09) faz a venda ser maior que a classe. `saleCents` > 0; lança
 * `RangeError` para entrada malformada.
 */
export function estimateSaleTax(
  saleCents: Cents,
  positions: readonly TaxPosition[],
): SaleTaxEstimate {
  assertCents(saleCents);
  if (saleCents <= 0) {
    throw new RangeError("valor de venda precisa ser maior que zero");
  }
  if (!Array.isArray(positions)) {
    throw new RangeError("lista de posições inválida");
  }
  positions.forEach(assertTaxPosition);

  const values = positions.map((position) => BigInt(position.valueCents));
  const total = values.reduce((sum, value) => sum + value, 0n);
  if (total === 0n) {
    return {
      estimatedCents: null,
      exemptCents: 0,
      notCalculatedCents: saleCents,
      missingData: [],
    };
  }

  const shares = splitSale(BigInt(saleCents), values, total);
  let estimated: bigint | null = null;
  let exempt = 0n;
  let notCalculated = 0n;
  const missingData: SaleTaxEstimate["missingData"] = [];
  positions.forEach(({ code, quantity, averagePriceCents }, index) => {
    const value = values[index]!;
    // Posição sem valor não entra na venda.
    if (value === 0n) return;
    const share = shares[index]!;
    const treatment = taxTreatment(code);
    if (treatment === "exempt") {
      exempt += share;
    } else if (treatment === "not-calculated") {
      notCalculated += share;
    } else if (quantity === null || averagePriceCents === null) {
      const missing: ("quantity" | "averagePrice")[] = [];
      if (quantity === null) missing.push("quantity");
      if (averagePriceCents === null) missing.push("averagePrice");
      missingData.push({ code, missing });
    } else {
      estimated =
        (estimated ?? 0n) +
        etfTax(share, value, BigInt(quantity), BigInt(averagePriceCents));
    }
  });

  return {
    estimatedCents: estimated === null ? null : toCents(estimated),
    exemptCents: toCents(exempt),
    notCalculatedCents: toCents(notCalculated),
    missingData,
  };
}
