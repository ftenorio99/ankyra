/**
 * Série teórica da metodologia, TIR e séries em base 100 (RN-16).
 *
 * Tudo é função pura: retornos, série da Selic, período e metodologia entram
 * por parâmetro. Patrimônio, cota e fluxos são `number` (ponto flutuante), sem
 * centavos: a cota precisa coincidir com a da implementação de referência com
 * tolerância de 1e-9 (ADR 0003), e a cota teórica não gera ordem (ADR 0007).
 */
import { planType } from "./calendar";
import {
  type Competence,
  addMonths,
  monthsSince,
  parseCompetence,
} from "./competence";
import {
  ASSET_CLASSES,
  type AssetClass,
  type Methodology,
} from "./methodology";
import { type SelicSeries, cycleState, effectiveWeights } from "./signal";

/** Retornos mensais por classe, em fração (`0.0107` = 1,07%), por competência. */
export type MonthlyReturns = Readonly<
  Record<Competence, Readonly<Record<AssetClass, number>>>
>;

export interface SimulationInput {
  returns: MonthlyReturns;
  selicSeries: SelicSeries;
  start: Competence;
  end: Competence;
  /** Patrimônio inicial em reais, maior que 0. */
  initial: number;
  /** Aporte mensal em reais, 0 ou mais. */
  contribution: number;
  methodology: Methodology;
}

export interface SimulationMonth {
  month: Competence;
  /** Patrimônio no fim do mês, depois do aporte e do rebalanceamento. */
  wealth: number;
  /** Cota teórica acumulada, começando em 1, medida antes do aporte. */
  quota: number;
  brazilOutside: boolean;
}

export interface Simulation {
  months: readonly SimulationMonth[];
  /** `[−inicial, −aporte × n]`, com o patrimônio final somado ao último. */
  cashFlows: readonly number[];
}

/** Intervalo e iterações da bisseção da TIR mensal, como na referência. */
const IRR_LOWER = -0.5;
const IRR_UPPER = 0.5;
const IRR_ITERATIONS = 200;
const MONTHS_PER_YEAR = 12;

function total(position: Record<AssetClass, number>): number {
  let sum = 0;
  for (const assetClass of ASSET_CLASSES) sum += position[assetClass];
  return sum;
}

function assertReturnsOf(returns: MonthlyReturns, month: Competence): void {
  const row = (returns as Record<string, unknown>)[month];
  if (typeof row !== "object" || row === null) {
    throw new RangeError(`sem retornos para ${month}`);
  }
  const values = row as Record<string, unknown>;
  for (const assetClass of ASSET_CLASSES) {
    const value = values[assetClass];
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new RangeError(
        `retorno inválido de ${assetClass} em ${month}: ${String(value)}`,
      );
    }
  }
}

/**
 * RN-16: cota teórica mês a mês, na ordem do `simular` da referência. A
 * carteira começa nos pesos efetivos do estado de `start − 1`; em cada mês,
 * rende, mede a cota, avalia o estado no fechamento, recebe o aporte nos pesos
 * efetivos do estado novo e é rebalanceada quando a RN-06 indica.
 */
export function simulate(input: SimulationInput): Simulation {
  const start = parseCompetence(input.start);
  const end = parseCompetence(input.end);
  const length = monthsSince(end, start) + 1;
  if (length < 1) {
    throw new RangeError(`início ${start} depois do fim ${end}`);
  }
  const { initial, contribution, returns, selicSeries, methodology } = input;
  if (!Number.isFinite(initial) || initial <= 0) {
    throw new RangeError(`patrimônio inicial inválido: ${String(initial)}`);
  }
  if (!Number.isFinite(contribution) || contribution < 0) {
    throw new RangeError(`aporte inválido: ${String(contribution)}`);
  }
  const months = Array.from({ length }, (_, index) => addMonths(start, index));
  for (const month of months) assertReturnsOf(returns, month);

  const startState = cycleState(selicSeries, addMonths(start, -1)).state;
  let weights = effectiveWeights(methodology, startState);
  let position = Object.fromEntries(
    ASSET_CLASSES.map((c) => [c, weights[c] * initial]),
  ) as Record<AssetClass, number>;
  let quota = 1;
  const cashFlows: number[] = [-initial];
  const history: SimulationMonth[] = [];

  for (const month of months) {
    const monthReturns = returns[month]!;
    const before = total(position);
    for (const c of ASSET_CLASSES) position[c] *= 1 + monthReturns[c];
    quota *= total(position) / before;

    const state = cycleState(selicSeries, month).state;
    weights = effectiveWeights(methodology, state);
    for (const c of ASSET_CLASSES) position[c] += weights[c] * contribution;
    if (planType(selicSeries, month).type === "rebalance") {
      const wealth = total(position);
      position = Object.fromEntries(
        ASSET_CLASSES.map((c) => [c, weights[c] * wealth]),
      ) as Record<AssetClass, number>;
    }

    cashFlows.push(-contribution);
    history.push({
      month,
      wealth: total(position),
      quota,
      brazilOutside: state === "outside",
    });
  }
  cashFlows[cashFlows.length - 1]! += history[history.length - 1]!.wealth;
  return { months: history, cashFlows };
}

function presentValue(cashFlows: readonly number[], rate: number): number {
  let value = 0;
  cashFlows.forEach((flow, index) => {
    value += flow / (1 + rate) ** index;
  });
  return value;
}

/**
 * TIR anual: a taxa mensal que zera o valor presente dos fluxos, achada por
 * bisseção em [−0,5; 0,5] com 200 iterações (como a referência), anualizada
 * por `(1 + r)^12 − 1`.
 */
export function irr(cashFlows: readonly number[]): number {
  if (!Array.isArray(cashFlows) || cashFlows.length < 2) {
    throw new RangeError("a TIR precisa de pelo menos dois fluxos");
  }
  for (const flow of cashFlows) {
    if (typeof flow !== "number" || !Number.isFinite(flow)) {
      throw new RangeError(`fluxo inválido: ${String(flow)}`);
    }
  }
  if (!cashFlows.some((f) => f < 0) || !cashFlows.some((f) => f > 0)) {
    throw new RangeError("a TIR precisa de fluxos negativos e positivos");
  }
  if (
    Math.sign(presentValue(cashFlows, IRR_LOWER)) ===
    Math.sign(presentValue(cashFlows, IRR_UPPER))
  ) {
    throw new RangeError("a TIR mensal está fora de [−50%, 50%]");
  }
  let low = IRR_LOWER;
  let high = IRR_UPPER;
  let middle = (low + high) / 2;
  for (let step = 0; step < IRR_ITERATIONS; step += 1) {
    middle = (low + high) / 2;
    if (presentValue(cashFlows, middle) > 0) low = middle;
    else high = middle;
  }
  return (1 + middle) ** MONTHS_PER_YEAR - 1;
}

/**
 * RN-16: série em base 100, um valor por mês: `100 × Π(1 + multiplier × r)`.
 * CDI: `base100(cdi)`; LCI 92%: `base100(cdi, 0.92)`.
 */
export function base100(
  monthlyReturns: readonly number[],
  multiplier = 1,
): number[] {
  if (!Number.isFinite(multiplier) || multiplier < 0) {
    throw new RangeError(`multiplicador inválido: ${String(multiplier)}`);
  }
  let value = 100;
  return monthlyReturns.map((monthlyReturn) => {
    if (typeof monthlyReturn !== "number" || !Number.isFinite(monthlyReturn)) {
      throw new RangeError(`retorno inválido: ${String(monthlyReturn)}`);
    }
    value *= 1 + multiplier * monthlyReturn;
    return value;
  });
}

/** Valores de um fechamento ativo usados pela cota real (RN-17, RN-24). */
export interface RealQuotaClose {
  competence: Competence;
  /** Inteiro ≥ 0: valor da carteira antes do aporte do mês, em centavos. */
  valueBeforeCents: number;
  /** Inteiro ≥ 0: aporte do mês, em centavos. */
  contributionCents: number;
}

export interface RealQuotaMonth {
  month: Competence;
  /** RN-17: retorno do mês, com o aporte entrando no fim do mês. */
  monthlyReturn: number;
  /** Cota real em base 100 no fim do mês. */
  value: number;
}

function assertCents(value: unknown, field: string, month: string): void {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new RangeError(`${field} inválido em ${month}: ${String(value)}`);
  }
}

/**
 * RN-17: cota real em base 100 (100 no fim de `start − 1`), de `start` até
 * `end` no máximo, parando no primeiro mês não calculável. Lista vazia sem
 * fechamento em `start` ou com `vb(start) = 0`.
 *
 * O fechamento de `M` é feito no início de `M`: `vb(M + 1)` é o valor no fim
 * de `M`, já com o aporte `c(M)`. Por isso
 * `retorno(M) = (vb(M + 1) − c(M)) / vb(M) − 1`. O encadeamento para no
 * primeiro mês sem `F(M)` ou `F(M + 1)`, com `vb(M) = 0` ou com fator
 * `vb(M + 1) − c(M)` negativo.
 */
export function realQuota(input: {
  closes: readonly RealQuotaClose[];
  start: Competence;
  end: Competence;
}): RealQuotaMonth[] {
  const start = parseCompetence(input.start);
  const end = parseCompetence(input.end);
  if (monthsSince(end, start) < 0) {
    throw new RangeError(`início ${start} depois do fim ${end}`);
  }
  const byMonth = new Map<Competence, RealQuotaClose>();
  for (const close of input.closes) {
    const month = parseCompetence(close.competence);
    assertCents(close.valueBeforeCents, "valor antes do aporte", month);
    assertCents(close.contributionCents, "aporte", month);
    if (byMonth.has(month)) {
      throw new RangeError(`dois fechamentos em ${month}`);
    }
    byMonth.set(month, close);
  }

  const months: RealQuotaMonth[] = [];
  let value = 100;
  for (let month = start; month <= end; month = addMonths(month, 1)) {
    const current = byMonth.get(month);
    const next = byMonth.get(addMonths(month, 1));
    if (current === undefined || next === undefined) break;
    if (current.valueBeforeCents === 0) break;
    const finalValue = next.valueBeforeCents - current.contributionCents;
    if (finalValue < 0) break;
    const monthlyReturn = finalValue / current.valueBeforeCents - 1;
    value *= 1 + monthlyReturn;
    months.push({ month, monthlyReturn, value });
  }
  return months;
}
