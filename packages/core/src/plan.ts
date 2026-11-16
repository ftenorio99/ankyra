/**
 * Ordens do plano do mês (RN-07, RN-08, RN-09, RN-11, RN-12).
 *
 * Tudo é função pura: a carteira, o aporte, os pesos efetivos, o tipo do plano
 * e as preferências entram por parâmetro. Dinheiro em centavos inteiros
 * (ADR 0007); pesos e desvios em `number`.
 */
import type { PlanKind } from "./calendar";
import {
  ASSET_CLASSES,
  type AssetClass,
  type BlockId,
  type Methodology,
  getBlocks,
  isWeightSumOne,
} from "./methodology";
import {
  type Cents,
  assertCents,
  roundToMultiple,
  splitProportionally,
  sumCents,
} from "./money";

/** Parâmetros do RN-09: ordem mínima e múltiplo, em centavos. */
export interface PlanPreferences {
  minimumOrder: Cents;
  roundLot: Cents;
}

/** Padrões do RN-09: ordem mínima de R$ 100 e múltiplo de R$ 10. */
export const DEFAULT_PLAN_PREFERENCES: Readonly<PlanPreferences> =
  Object.freeze({ minimumOrder: 10_000, roundLot: 1_000 });

export interface PlanInput {
  current: Readonly<Record<AssetClass, Cents>>;
  contribution: Cents;
  /** Pesos efetivos do mês (RN-05). */
  weights: Readonly<Record<AssetClass, number>>;
  kind: PlanKind;
  preferences: PlanPreferences;
}

/** Explicação das ordens (RN-12), como dados; o texto é da interface. */
export interface PlanExplanation {
  aboveTarget: readonly AssetClass[];
  zeroedByMinimum: readonly AssetClass[];
  /** `executable.CDI − computed.CDI`, com sinal. */
  addedToAnchorCents: Cents;
}

export interface MonthlyPlan {
  target: Record<AssetClass, Cents>;
  computed: Record<AssetClass, Cents>;
  executable: Record<AssetClass, Cents>;
  explanation: PlanExplanation;
}

export interface Deviation {
  /** Fração da carteira (ex.: 0.381). */
  currentWeight: number;
  targetWeight: number;
  /** Desvio em pontos percentuais (ex.: -1.86). */
  deviationPp: number;
  onTarget: boolean;
}

export interface Deviations {
  classes: Record<AssetClass, Deviation>;
  blocks: Record<BlockId, Deviation>;
}

/** RN-11: "no alvo" quando o desvio fica abaixo de 0,5 pp. */
const ON_TARGET_LIMIT_PP = 0.5;

const PLAN_KINDS: readonly PlanKind[] = ["contribution", "rebalance"];

const NON_ANCHOR_CLASSES: readonly AssetClass[] = ASSET_CLASSES.filter(
  (assetClass) => assetClass !== "CDI",
);

function assertNonNegativeCents(value: unknown, label: string): void {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} inválido: ${String(value)}`);
  }
}

function assertCurrent(current: unknown): void {
  if (typeof current !== "object" || current === null) {
    throw new RangeError("carteira atual inválida");
  }
  const values = current as Record<string, unknown>;
  for (const assetClass of ASSET_CLASSES) {
    if (!(assetClass in values)) {
      throw new RangeError(`carteira atual sem a classe ${assetClass}`);
    }
    assertNonNegativeCents(values[assetClass], `valor atual de ${assetClass}`);
  }
}

function assertWeights(weights: unknown): void {
  if (typeof weights !== "object" || weights === null) {
    throw new RangeError("pesos inválidos");
  }
  const values = weights as Record<string, unknown>;
  let sum = 0;
  for (const assetClass of ASSET_CLASSES) {
    const weight = values[assetClass];
    if (typeof weight !== "number" || !Number.isFinite(weight) || weight < 0) {
      throw new RangeError(
        `peso inválido para ${assetClass}: ${String(weight)}`,
      );
    }
    sum += weight;
  }
  if (!isWeightSumOne(sum)) {
    throw new RangeError(`a soma dos pesos é ${sum}, e não 1`);
  }
}

function assertPreferences(preferences: unknown): void {
  if (typeof preferences !== "object" || preferences === null) {
    throw new RangeError("preferências inválidas");
  }
  const { minimumOrder, roundLot } = preferences as Record<string, unknown>;
  assertNonNegativeCents(minimumOrder, "ordem mínima");
  if (
    typeof roundLot !== "number" ||
    !Number.isSafeInteger(roundLot) ||
    roundLot < 1
  ) {
    throw new RangeError(`múltiplo inválido: ${String(roundLot)}`);
  }
}

function byClass(
  value: (assetClass: AssetClass) => Cents,
): Record<AssetClass, Cents> {
  return Object.fromEntries(
    ASSET_CLASSES.map((assetClass) => [assetClass, value(assetClass)]),
  ) as Record<AssetClass, Cents>;
}

/**
 * RN-08 com falta: reparte o aporte na proporção das faltas pelo método do
 * maior resto, em aritmética inteira exata. Cada classe recebe o piso da sua
 * parte; os centavos que faltam vão, um a um, às maiores partes fracionárias
 * (empate: a ordem de `ASSET_CLASSES`). Classe sem falta recebe 0.
 *
 * Exceção pontual à ADR 0007 (resíduo no `CDI`), registrada na SPEC-17: com o
 * `CDI` acima do alvo, o resíduo daria a ele centavos, até negativos, contra
 * "nenhuma ordem negativa" (vetores) e a RN-12.
 */
function splitByLargestRemainder(
  contribution: Cents,
  shortfall: Record<AssetClass, Cents>,
): Record<AssetClass, Cents> {
  const total = BigInt(sumCents(ASSET_CLASSES.map((c) => shortfall[c])));
  const amount = BigInt(contribution);
  const parts = byClass(() => 0);
  const remainders: { assetClass: AssetClass; remainder: bigint }[] = [];
  let allocated = 0n;
  for (const assetClass of ASSET_CLASSES) {
    const numerator = amount * BigInt(shortfall[assetClass]);
    const floor = numerator / total;
    parts[assetClass] = Number(floor);
    allocated += floor;
    remainders.push({ assetClass, remainder: numerator % total });
  }
  // `sort` é estável: no empate, vale a ordem de `ASSET_CLASSES`.
  remainders.sort((a, b) =>
    a.remainder === b.remainder ? 0 : a.remainder > b.remainder ? -1 : 1,
  );
  let missing = Number(amount - allocated);
  for (const { assetClass } of remainders) {
    if (missing === 0) break;
    parts[assetClass] += 1;
    missing -= 1;
  }
  return parts;
}

function computedOrders(
  input: PlanInput,
  target: Record<AssetClass, Cents>,
): Record<AssetClass, Cents> {
  const { current, contribution, weights, kind } = input;
  if (kind === "rebalance") {
    // RN-07: a soma dá o aporte, porque a soma da meta é o total.
    return byClass((c) => target[c] - current[c]);
  }
  // RN-08.
  const shortfall = byClass((c) => Math.max(0, target[c] - current[c]));
  const totalShortfall = sumCents(ASSET_CLASSES.map((c) => shortfall[c]));
  if (totalShortfall > 0)
    return splitByLargestRemainder(contribution, shortfall);
  return splitProportionally(contribution, weights);
}

/**
 * RN-09: no mês de aporte, zera as ordens abaixo da ordem mínima, antes ou
 * depois de arredondar; arredonda as demais ao múltiplo; o `CDI` fica com o
 * resíduo. No mês de aporte, se o resíduo
 * ficar negativo, tira um múltiplo da classe de maior ganho de arredondamento
 * até ele voltar a zero ou mais (SPEC-17).
 */
function executableOrders(
  input: PlanInput,
  computed: Record<AssetClass, Cents>,
): Record<AssetClass, Cents> {
  const { contribution, kind, preferences } = input;
  const { minimumOrder, roundLot } = preferences;
  const executable = byClass(() => 0);
  for (const assetClass of NON_ANCHOR_CLASSES) {
    const order = computed[assetClass];
    if (kind === "contribution" && order < minimumOrder) {
      executable[assetClass] = 0;
      continue;
    }
    const rounded = roundToMultiple(order, roundLot);
    // Com a mínima fora do múltiplo (ex.: mínima R$ 100, múltiplo R$ 30), o
    // arredondamento para baixo pode deixar a ordem abaixo da mínima: no mês de
    // aporte, ela também é zerada (RN-09 item 1; CA10 da SPEC-17).
    executable[assetClass] =
      kind === "contribution" && rounded < minimumOrder ? 0 : rounded;
  }
  const residual = (): Cents =>
    contribution - sumCents(NON_ANCHOR_CLASSES.map((c) => executable[c]));
  executable.CDI = residual();

  while (kind === "contribution" && executable.CDI < 0) {
    let chosen: AssetClass | null = null;
    for (const assetClass of NON_ANCHOR_CLASSES) {
      if (executable[assetClass] <= 0) continue;
      const gain = executable[assetClass] - computed[assetClass];
      if (chosen === null || gain > executable[chosen] - computed[chosen]) {
        chosen = assetClass;
      }
    }
    if (chosen === null) {
      // Inalcançável: sem ordens positivas, o resíduo é o próprio aporte.
      throw new RangeError("resíduo negativo sem ordem para reduzir");
    }
    executable[chosen] -= roundLot;
    if (executable[chosen] < minimumOrder) executable[chosen] = 0;
    executable.CDI = residual();
  }
  if (executable.CDI === 0) executable.CDI = 0; // evita -0
  return executable;
}

/**
 * Plano do mês: meta, ordens calculadas (RN-07 ou RN-08), ordens executáveis
 * (RN-09) e explicação (RN-12).
 */
export function computePlan(input: PlanInput): MonthlyPlan {
  if (typeof input !== "object" || input === null) {
    throw new RangeError("entrada do plano inválida");
  }
  assertCurrent(input.current);
  assertNonNegativeCents(input.contribution, "aporte");
  assertWeights(input.weights);
  if (!PLAN_KINDS.includes(input.kind)) {
    throw new RangeError(`tipo do plano desconhecido: ${String(input.kind)}`);
  }
  assertPreferences(input.preferences);

  const { current, contribution, weights } = input;
  const total = sumCents([
    ...ASSET_CLASSES.map((c) => current[c]),
    contribution,
  ]);
  assertCents(total);
  const target = splitProportionally(total, weights);
  const computed = computedOrders(input, target);
  const executable = executableOrders(input, computed);

  return {
    target,
    computed,
    executable,
    explanation: {
      aboveTarget: ASSET_CLASSES.filter((c) => current[c] > target[c]),
      zeroedByMinimum: NON_ANCHOR_CLASSES.filter(
        (c) => computed[c] > 0 && executable[c] === 0,
      ),
      addedToAnchorCents: executable.CDI - computed.CDI,
    },
  };
}

/** Arredonda a 9 casas, para 0,5 pp exato não virar 0,4999… (SPEC-17). */
function roundToNinePlaces(value: number): number {
  return Math.round(value * 1e9) / 1e9;
}

function deviation(currentWeight: number, targetWeight: number): Deviation {
  const deviationPp = (currentWeight - targetWeight) * 100;
  return {
    currentWeight,
    targetWeight,
    deviationPp,
    onTarget: Math.abs(roundToNinePlaces(deviationPp)) < ON_TARGET_LIMIT_PP,
  };
}

/** RN-11: desvio por classe e por bloco, em pontos percentuais. */
export function deviations(
  current: Readonly<Record<AssetClass, Cents>>,
  weights: Readonly<Record<AssetClass, number>>,
  methodology: Methodology,
): Deviations {
  assertCurrent(current);
  assertWeights(weights);
  const total = sumCents(ASSET_CLASSES.map((c) => current[c]));
  if (total === 0) {
    throw new RangeError("carteira vazia: o desvio não está definido");
  }
  const classes = Object.fromEntries(
    ASSET_CLASSES.map((c) => [c, deviation(current[c] / total, weights[c])]),
  ) as Record<AssetClass, Deviation>;
  const blockMap = getBlocks(methodology);
  const blocks = Object.fromEntries(
    (Object.keys(blockMap) as BlockId[]).map((block) => {
      let value = 0;
      let weight = 0;
      for (const assetClass of blockMap[block]) {
        value += current[assetClass];
        weight += weights[assetClass];
      }
      return [block, deviation(value / total, weight)];
    }),
  ) as Record<BlockId, Deviation>;
  return { classes, blocks };
}
