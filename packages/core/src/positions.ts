/**
 * Posições do usuário: classificação pelo código (RN-13) e soma por classe.
 *
 * Tudo é função pura. As datas chegam como data civil de America/Sao_Paulo,
 * convertidas pelo chamador.
 */
import { type CivilDate, isCivilDate } from "./competence";
import { ASSET_CLASSES, type AssetClass } from "./methodology";
import { type Cents, sumCents } from "./money";

/** Como a posição ganhou a classe: pela regra, pelo usuário ou ainda sem classe. */
export type PositionMapping = "automatic" | "manual" | "pending";

export interface Position {
  code: string;
  /** `null` = fora da estratégia ou pendente. */
  assetClass: AssetClass | null;
  mapping: PositionMapping;
  valueCents: Cents;
  /** Data civil (`AAAA-MM-DD`) da última atualização (RN-14). */
  updatedAt: CivilDate;
}

export interface PositionClassification {
  assetClass: AssetClass | null;
  mapping: "automatic" | "pending";
}

export interface GroupedPositions {
  byClass: Record<AssetClass, Cents>;
  outsideStrategy: readonly Position[];
}

const MAPPINGS: readonly PositionMapping[] = ["automatic", "manual", "pending"];

/** RN-13: tickers reconhecidos pelo código exato. */
const TICKERS: Readonly<Record<string, AssetClass>> = {
  LFTS11: "CDI",
  B5P211: "IMAB5",
  BOVA11: "IBOV",
  IBOB11: "IBOV",
  IB5M11: "IMAB5P",
  B5MB11: "IMAB5P",
  IRFM11: "IRFM",
  WRLD11: "GLOBAL",
};

/**
 * RN-13: tipos do `CDI` reconhecidos pelo começo do código, com a palavra
 * inteira (`LCI Banco X 2028`, mas não `LCIX11`). CDB com liquidez diária e
 * Tesouro IPCA+ até 5 anos ficam pendentes: o modelo de dados não guarda a
 * liquidez nem o vencimento (SPEC-19).
 */
const EXEMPT_PREFIXES: readonly string[] = ["LCI", "LCA"];
const CDI_PREFIXES: readonly string[] = [...EXEMPT_PREFIXES, "TESOURO SELIC"];

function normalize(code: string): string {
  return code.trim().replace(/\s+/g, " ").toUpperCase();
}

/** RN-13: o código é um dos tickers reconhecidos (todos são ETF). */
export function isTickerCode(code: string): boolean {
  return Object.hasOwn(TICKERS, normalize(code));
}

function startsWithWord(normalized: string, prefixes: readonly string[]) {
  return prefixes.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix} `),
  );
}

/** RN-15: o código começa pela palavra `LCI` ou `LCA` (isentas). */
export function isExemptCode(code: string): boolean {
  return startsWithWord(normalize(code), EXEMPT_PREFIXES);
}

/** RN-13: sugere a classe pelo código; o que não reconhece fica pendente. */
export function classifyPosition(code: string): PositionClassification {
  if (typeof code !== "string") {
    throw new RangeError(`código de posição inválido: ${String(code)}`);
  }
  const normalized = normalize(code);
  const ticker = Object.hasOwn(TICKERS, normalized)
    ? TICKERS[normalized]
    : undefined;
  if (ticker !== undefined) return { assetClass: ticker, mapping: "automatic" };
  if (startsWithWord(normalized, CDI_PREFIXES))
    return { assetClass: "CDI", mapping: "automatic" };
  return { assetClass: null, mapping: "pending" };
}

/**
 * Escolha de classe de quem grava a posição: seguir a regra (RN-13) ou
 * escolher à mão uma classe ou "fora da estratégia" (`null`).
 */
export type MappingChoice =
  | { mapping: "automatic" }
  | { mapping: "manual"; assetClass: AssetClass | null };

/**
 * RN-13: resolve o par classe e mapeamento a gravar. Com `automatic`, a classe
 * vem sempre da regra pelo código (sem classe, a posição fica pendente); com
 * `manual`, vale a escolha do usuário, mesmo que coincida com a da regra.
 */
export function resolveMapping(
  code: string,
  choice: MappingChoice,
): { assetClass: AssetClass | null; mapping: PositionMapping } {
  if (choice.mapping === "automatic") return classifyPosition(code);
  if (choice.mapping !== "manual") {
    throw new RangeError(
      `escolha de mapeamento inválida: ${String((choice as { mapping: unknown }).mapping)}`,
    );
  }
  const { assetClass } = choice;
  if (
    assetClass !== null &&
    !(ASSET_CLASSES as readonly unknown[]).includes(assetClass)
  ) {
    throw new RangeError(`classe inválida: ${String(assetClass)}`);
  }
  return { assetClass, mapping: "manual" };
}

/** Lança `RangeError` quando a posição não tem a forma de `Position`. */
export function assertPosition(position: unknown, index: number): void {
  const label = `posição ${index + 1}`;
  if (typeof position !== "object" || position === null) {
    throw new RangeError(`${label} inválida`);
  }
  const { code, assetClass, mapping, valueCents, updatedAt } =
    position as Record<string, unknown>;
  if (typeof code !== "string") {
    throw new RangeError(`${label} sem código`);
  }
  if (
    assetClass !== null &&
    !(ASSET_CLASSES as readonly unknown[]).includes(assetClass)
  ) {
    throw new RangeError(`${label} com classe inválida: ${String(assetClass)}`);
  }
  if (!(MAPPINGS as readonly unknown[]).includes(mapping)) {
    throw new RangeError(
      `${label} com mapeamento inválido: ${String(mapping)}`,
    );
  }
  if (
    typeof valueCents !== "number" ||
    !Number.isSafeInteger(valueCents) ||
    valueCents < 0
  ) {
    throw new RangeError(`${label} com valor inválido: ${String(valueCents)}`);
  }
  if (typeof updatedAt !== "string" || !isCivilDate(updatedAt)) {
    throw new RangeError(`${label} com data inválida: ${String(updatedAt)}`);
  }
}

/**
 * Soma as posições por classe; as sem classe (fora da estratégia ou
 * pendentes) saem à parte e não entram em `atual` (RN-13).
 */
export function groupByClass(positions: readonly Position[]): GroupedPositions {
  if (!Array.isArray(positions)) {
    throw new RangeError("lista de posições inválida");
  }
  positions.forEach(assertPosition);
  const byClass = Object.fromEntries(
    ASSET_CLASSES.map((assetClass) => [
      assetClass,
      sumCents(
        positions
          .filter((position) => position.assetClass === assetClass)
          .map((position) => position.valueCents),
      ),
    ]),
  ) as Record<AssetClass, Cents>;
  return {
    byClass,
    outsideStrategy: positions.filter(
      (position) => position.assetClass === null,
    ),
  };
}

/** Estado de mapeamento de um investimento sincronizado pelo agregador (F11). */
export type AggregatorMappingStatus =
  "mapped" | "suggested" | "pending" | "outside_strategy";

export interface AggregatorInvestmentInput {
  code: string | null;
  name: string;
  type: string | null;
  subtype: string | null;
}

export type AggregatorClassification =
  | { status: "mapped"; assetClass: AssetClass; suggestedAssetClass: null }
  | { status: "suggested"; assetClass: null; suggestedAssetClass: AssetClass }
  | { status: "pending"; assetClass: null; suggestedAssetClass: null };

const CDI_SUBTYPES = new Set(["CDB", "RDB", "LC", "DI", "FIXED_INCOME_FUND"]);

function hasTerm(text: string, terms: readonly string[]): boolean {
  if (!text) return false;
  return terms.some((term) => {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(
      `(?:^|[\\s\\-_/(),.])${escaped}(?:$|[\\s\\-_/(),.])`,
    ).test(text);
  });
}

function suggestAssetClass(
  code: string,
  name: string,
  type: string,
  subtype: string,
): AssetClass | null {
  if (hasTerm(name, ["IMA-B 5+", "IMAB5+", "IMAB5P"])) return "IMAB5P";
  if (hasTerm(name, ["IMA-B 5", "IMAB5", "IPCA", "IPCA+"])) return "IMAB5";
  if (hasTerm(name, ["IRF-M", "IRFM", "PREFIXADO", "LTN", "NTN-F"])) {
    return "IRFM";
  }
  const globalTerms = [
    "GLOBAL",
    "S&P 500",
    "SP500",
    "IVVB11",
    "ACWI",
    "VT",
    "EXTERIOR",
    "INTERNACIONAL",
  ];
  if (hasTerm(name, globalTerms) || hasTerm(code, globalTerms)) {
    return "GLOBAL";
  }
  const isEquityLike =
    type === "EQUITY" || subtype === "ETF" || subtype === "STOCK";
  const ibovTerms = ["IBOV", "BOV", "ACOES BRASIL", "AÇÕES BRASIL"];
  if (isEquityLike && (hasTerm(name, ibovTerms) || hasTerm(code, ibovTerms))) {
    return "IBOV";
  }
  const isCdiCandidate =
    CDI_SUBTYPES.has(subtype) ||
    ((type === "FIXED_INCOME" || type === "MUTUAL_FUND") &&
      hasTerm(name, ["CDB", "RDB", "DI", "SELIC", "POS-FIXADO", "PÓS-FIXADO"]));
  if (isCdiCandidate) return "CDI";
  return null;
}

/**
 * RN-13 / F11: classifica um investimento do agregador em `mapped` (regra
 * inequívoca da RN-13), `suggested` (indício pelos metadados) ou `pending`.
 */
export function classifyAggregatorInvestment(
  input: AggregatorInvestmentInput,
): AggregatorClassification {
  const code = typeof input.code === "string" ? input.code.trim() : "";
  if (code) {
    const byCode = classifyPosition(code);
    if (byCode.mapping === "automatic" && byCode.assetClass !== null) {
      return {
        status: "mapped",
        assetClass: byCode.assetClass,
        suggestedAssetClass: null,
      };
    }
  }
  const byName = classifyPosition(input.name);
  if (byName.mapping === "automatic" && byName.assetClass !== null) {
    return {
      status: "mapped",
      assetClass: byName.assetClass,
      suggestedAssetClass: null,
    };
  }
  const suggested = suggestAssetClass(
    normalize(code),
    normalize(input.name),
    normalize(input.type ?? ""),
    normalize(input.subtype ?? ""),
  );
  if (suggested !== null) {
    return {
      status: "suggested",
      assetClass: null,
      suggestedAssetClass: suggested,
    };
  }
  return { status: "pending", assetClass: null, suggestedAssetClass: null };
}
