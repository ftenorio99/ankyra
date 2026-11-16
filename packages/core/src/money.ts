/**
 * Dinheiro do domínio (ADR 0007): inteiros em centavos.
 *
 * `Cents` é um alias de `number`; as funções de entrada validam que o valor é
 * um inteiro seguro. Divisões proporcionais são feitas em ponto flutuante e
 * arredondadas ao centavo, com o resíduo numa classe indicada para a soma fechar.
 */
export type Cents = number;

/** Lança `RangeError` quando o valor não é um inteiro seguro de centavos. */
export function assertCents(value: number): asserts value is Cents {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`valor em centavos inválido: ${String(value)}`);
  }
}

/** Soma uma lista de centavos. Lista vazia dá 0. */
export function sumCents(values: readonly Cents[]): Cents {
  let total = 0;
  for (const value of values) {
    assertCents(value);
    total += value;
  }
  assertCents(total);
  return total;
}

/**
 * Arredonda ao inteiro mais próximo; no empate exato, para longe de zero,
 * igual para positivos e negativos. Nunca devolve `-0`.
 */
function roundHalfAwayFromZero(value: number): number {
  const rounded = Math.round(Math.abs(value));
  return rounded === 0 ? 0 : Math.sign(value) * rounded;
}

/**
 * Arredonda ao múltiplo mais próximo (RN-09). No empate exato, para longe de
 * zero: 500 com múltiplo 1000 dá 1000, e -500 dá -1000.
 */
export function roundToMultiple(value: Cents, multiple: Cents): Cents {
  assertCents(value);
  assertCents(multiple);
  if (multiple <= 0) {
    throw new RangeError(`múltiplo precisa ser maior que zero: ${multiple}`);
  }
  const magnitude = Math.abs(value);
  const remainder = magnitude % multiple;
  const base = magnitude - remainder;
  const rounded = remainder * 2 >= multiple ? base + multiple : base;
  if (rounded === 0) return 0;
  const result = value < 0 ? -rounded : rounded;
  assertCents(result);
  return result;
}

/**
 * Reparte `total` na proporção dos pesos. Cada parte, menos a do
 * `residualKey`, é arredondada ao centavo (empate para longe de zero); a parte
 * do `residualKey` é o que falta para a soma fechar exatamente em `total`.
 *
 * O resíduo pode ficar negativo em alguns centavos quando o peso do
 * `residualKey` é 0 e as outras partes arredondam para cima (SPEC-14, riscos).
 */
export function splitProportionally<K extends string>(
  total: Cents,
  weights: Readonly<Record<K, number>>,
  residualKey: NoInfer<K> = "CDI" as K,
): Record<K, Cents> {
  assertCents(total);
  const keys = Object.keys(weights) as K[];
  if (!keys.includes(residualKey)) {
    throw new RangeError(`classe do resíduo ausente dos pesos: ${residualKey}`);
  }
  let weightSum = 0;
  for (const key of keys) {
    const weight = weights[key];
    if (!Number.isFinite(weight) || weight < 0) {
      throw new RangeError(`peso inválido para ${key}: ${String(weight)}`);
    }
    weightSum += weight;
  }
  if (weightSum === 0) {
    throw new RangeError("a soma dos pesos é zero");
  }

  const shares = {} as Record<K, Cents>;
  let allocated = 0;
  for (const key of keys) {
    if (key === residualKey) continue;
    const share = roundHalfAwayFromZero((total * weights[key]) / weightSum);
    assertCents(share);
    shares[key] = share;
    allocated += share;
  }
  const residual = total - allocated;
  assertCents(residual);
  shares[residualKey] = residual === 0 ? 0 : residual;
  return shares;
}
