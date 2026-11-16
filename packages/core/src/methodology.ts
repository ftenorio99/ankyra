/**
 * Carga e validação da metodologia versionada (RN-01, RN-02; ADR 0004).
 *
 * O núcleo não lê arquivo: recebe o JSON já lido, valida e devolve os mesmos
 * valores com nomes em camelCase. A validação é escrita à mão porque o núcleo
 * não importa nada fora de si mesmo (ADR 0003).
 */
import {
  type CivilDate,
  type Competence,
  isCivilDate,
  parseCompetence,
} from "./competence";

export const ASSET_CLASSES = [
  "CDI",
  "IMAB5",
  "IBOV",
  "IMAB5P",
  "IRFM",
  "GLOBAL",
] as const;

export type AssetClass = (typeof ASSET_CLASSES)[number];

export type BlockId = "anchor" | "inflation" | "brazil" | "world";

/** Classes dos blocos de composição fixa (RN-02). As demais formam o bloco Brasil. */
const FIXED_BLOCKS = {
  anchor: ["CDI"],
  inflation: ["IMAB5"],
  world: ["GLOBAL"],
} as const satisfies Record<Exclude<BlockId, "brazil">, readonly AssetClass[]>;

const FIXED_BLOCK_CLASSES: readonly AssetClass[] =
  Object.values(FIXED_BLOCKS).flat();

export interface Methodology {
  name: string;
  version: string;
  frozenAt: CivilDate;
  trackingStart: Competence;
  targetWeights: Readonly<Record<AssetClass, number>>;
  brazilBlock: readonly AssetClass[];
  selicCycleRule: string;
  rebalancing: string;
  vehicles: Readonly<Record<AssetClass, string>>;
  benchmarks: Readonly<{ CDI: string; LCI92: string }>;
  reviewCriteria: string;
}

/** Erro de carga da metodologia, com todos os problemas encontrados. */
export class MethodologyError extends Error {
  readonly issues: readonly string[];

  constructor(issues: readonly string[]) {
    super(`metodologia inválida:\n- ${issues.join("\n- ")}`);
    this.name = "MethodologyError";
    this.issues = issues;
  }
}

/** Tolerância da soma dos pesos (RN-01). */
const WEIGHT_SUM_TOLERANCE = 1e-9;
/**
 * Margem do erro de arredondamento da própria soma em ponto flutuante: sem ela,
 * pesos que se afastam exatamente 1e-9 de 1 dariam um afastamento medido de
 * 1,000000082740371e-9 e seriam recusados. O erro da soma fica perto de
 * 8,3e-17, abaixo de `Number.EPSILON`, e a margem não deixa passar um
 * afastamento de 1,000001e-9.
 */
const FLOAT_SUM_SLACK = Number.EPSILON;

/**
 * Diz se a soma dos pesos é 1 dentro da tolerância da RN-01. Uso interno do
 * pacote (o `plan.ts` valida os pesos efetivos com a mesma regra); não sai pelo
 * `index.ts`.
 */
export function isWeightSumOne(sum: number): boolean {
  return Math.abs(sum - 1) <= WEIGHT_SUM_TOLERANCE + FLOAT_SUM_SLACK;
}

const TOP_LEVEL_KEYS = [
  "name",
  "version",
  "frozen_at",
  "tracking_start",
  "target_weights",
  "brazil_block",
  "selic_cycle_rule",
  "rebalancing",
  "vehicles",
  "benchmarks",
  "review_criteria",
] as const;

const BENCHMARK_KEYS = ["CDI", "LCI92"] as const;

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isAssetClass(value: unknown): value is AssetClass {
  return (
    typeof value === "string" &&
    (ASSET_CLASSES as readonly string[]).includes(value)
  );
}

function isNonEmptyText(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function describe(value: unknown): string {
  return JSON.stringify(value) ?? String(value);
}

function checkText(json: JsonObject, key: string, issues: string[]): void {
  if (key in json && !isNonEmptyText(json[key])) {
    issues.push(`${key}: precisa ser um texto não vazio`);
  }
}

function checkTargetWeights(value: unknown, issues: string[]): void {
  if (!isObject(value)) {
    issues.push("target_weights: precisa ser um objeto");
    return;
  }
  for (const key of Object.keys(value)) {
    if (!isAssetClass(key))
      issues.push(`target_weights.${key}: classe desconhecida`);
  }
  let sum = 0;
  let allValid = true;
  for (const assetClass of ASSET_CLASSES) {
    const weight = value[assetClass];
    if (!(assetClass in value)) {
      issues.push(`target_weights.${assetClass}: classe ausente`);
      allValid = false;
    } else if (typeof weight !== "number" || !Number.isFinite(weight)) {
      issues.push(
        `target_weights.${assetClass}: peso precisa ser um número finito`,
      );
      allValid = false;
    } else if (weight < 0) {
      issues.push(`target_weights.${assetClass}: peso negativo`);
      allValid = false;
    } else if (weight > 1) {
      issues.push(`target_weights.${assetClass}: peso maior que 1`);
      allValid = false;
    } else {
      sum += weight;
    }
  }
  if (allValid && !isWeightSumOne(sum)) {
    issues.push(`target_weights: a soma dos pesos é ${sum}, e não 1`);
  }
}

function checkBrazilBlock(value: unknown, issues: string[]): void {
  if (!Array.isArray(value)) {
    issues.push("brazil_block: precisa ser uma lista");
    return;
  }
  if (value.length === 0) {
    issues.push("brazil_block: lista vazia");
    return;
  }
  const seen = new Set<string>();
  value.forEach((item, index) => {
    const path = `brazil_block[${index}]`;
    if (!isAssetClass(item)) {
      issues.push(`${path}: classe desconhecida ${describe(item)}`);
      return;
    }
    if (seen.has(item)) issues.push(`${path}: classe repetida ${item}`);
    seen.add(item);
    if (FIXED_BLOCK_CLASSES.includes(item)) {
      issues.push(`${path}: ${item} pertence a outro bloco`);
    }
  });
  for (const assetClass of ASSET_CLASSES) {
    if (!FIXED_BLOCK_CLASSES.includes(assetClass) && !seen.has(assetClass)) {
      issues.push(`brazil_block: ${assetClass} fica fora de todos os blocos`);
    }
  }
}

function checkVehicles(value: unknown, issues: string[]): void {
  if (!isObject(value)) {
    issues.push("vehicles: precisa ser um objeto");
    return;
  }
  for (const assetClass of ASSET_CLASSES) {
    if (!isNonEmptyText(value[assetClass])) {
      issues.push(`vehicles.${assetClass}: precisa ser um texto não vazio`);
    }
  }
}

function checkBenchmarks(value: unknown, issues: string[]): void {
  if (!isObject(value)) {
    issues.push("benchmarks: precisa ser um objeto");
    return;
  }
  for (const key of BENCHMARK_KEYS) {
    if (!isNonEmptyText(value[key])) {
      issues.push(`benchmarks.${key}: precisa ser um texto não vazio`);
    }
  }
}

function checkCompetence(value: unknown, issues: string[]): void {
  try {
    if (typeof value !== "string") throw new RangeError();
    parseCompetence(value);
  } catch {
    issues.push(`tracking_start: competência inválida ${describe(value)}`);
  }
}

/**
 * Valida o JSON da metodologia e devolve os mesmos valores em camelCase.
 * Junta todos os problemas num único `MethodologyError`.
 */
export function loadMethodology(json: unknown): Methodology {
  if (!isObject(json)) {
    throw new MethodologyError(["metodologia: precisa ser um objeto"]);
  }
  const issues: string[] = [];

  for (const key of Object.keys(json)) {
    if (!(TOP_LEVEL_KEYS as readonly string[]).includes(key)) {
      issues.push(`${key}: chave desconhecida`);
    }
  }
  for (const key of TOP_LEVEL_KEYS) {
    if (!(key in json)) issues.push(`${key}: campo ausente`);
  }

  checkText(json, "name", issues);
  if (
    "version" in json &&
    (typeof json.version !== "string" || !/^v\d+$/.test(json.version))
  ) {
    issues.push(
      `version: formato precisa ser v<n>, recebido ${describe(json.version)}`,
    );
  }
  if (
    "frozen_at" in json &&
    (typeof json.frozen_at !== "string" || !isCivilDate(json.frozen_at))
  ) {
    issues.push(`frozen_at: data inválida ${describe(json.frozen_at)}`);
  }
  if ("tracking_start" in json) checkCompetence(json.tracking_start, issues);
  if ("target_weights" in json) checkTargetWeights(json.target_weights, issues);
  if ("brazil_block" in json) checkBrazilBlock(json.brazil_block, issues);
  checkText(json, "selic_cycle_rule", issues);
  checkText(json, "rebalancing", issues);
  checkText(json, "review_criteria", issues);
  if ("vehicles" in json) checkVehicles(json.vehicles, issues);
  if ("benchmarks" in json) checkBenchmarks(json.benchmarks, issues);

  if (issues.length > 0) throw new MethodologyError(issues);

  const weights = json.target_weights as Record<AssetClass, number>;
  const vehicles = json.vehicles as Record<AssetClass, string>;
  const benchmarks = json.benchmarks as Record<
    (typeof BENCHMARK_KEYS)[number],
    string
  >;
  return {
    name: json.name as string,
    version: json.version as string,
    frozenAt: json.frozen_at as CivilDate,
    trackingStart: json.tracking_start as Competence,
    targetWeights: Object.fromEntries(
      ASSET_CLASSES.map((c) => [c, weights[c]]),
    ) as Record<AssetClass, number>,
    brazilBlock: [...(json.brazil_block as AssetClass[])],
    selicCycleRule: json.selic_cycle_rule as string,
    rebalancing: json.rebalancing as string,
    vehicles: Object.fromEntries(
      ASSET_CLASSES.map((c) => [c, vehicles[c]]),
    ) as Record<AssetClass, string>,
    benchmarks: { CDI: benchmarks.CDI, LCI92: benchmarks.LCI92 },
    reviewCriteria: json.review_criteria as string,
  };
}

/** Composição dos blocos (RN-02): cada classe em exatamente um bloco. */
export function getBlocks(
  methodology: Methodology,
): Readonly<Record<BlockId, readonly AssetClass[]>> {
  return {
    anchor: [...FIXED_BLOCKS.anchor],
    inflation: [...FIXED_BLOCKS.inflation],
    brazil: [...methodology.brazilBlock],
    world: [...FIXED_BLOCKS.world],
  };
}
