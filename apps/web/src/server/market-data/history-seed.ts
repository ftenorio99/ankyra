import {
  type CivilDate,
  type Competence,
  RETURN_SERIES,
  type ReturnSeries,
  isCivilDate,
  parseCompetence,
} from "@ankyra/core";
import type { Database } from "../../db/client";
import { monthlyReturns, selicTarget } from "../../db/schema";

/** Valor de `source` das linhas de `monthly_returns` vindas da base de pesquisa. */
export const SEED_SOURCE = "seed";

/** Arquivos da semente, lidos de `packages/core/test/fixtures/` (só leitura). */
export const SEED_FILES = {
  returns: "dados_v1.csv",
  selic: "selic_meta_diaria.csv",
} as const;

/** Tamanho do lote, como em `upsertSelicTarget`. */
const BATCH_SIZE = 1_000;

/** Erro de formato num dos arquivos; `line` conta o cabeçalho como linha 1. */
export class SeedFormatError extends Error {
  readonly file: string;
  readonly line: number;

  constructor(file: string, line: number) {
    super(`formato inválido em ${file}, linha ${line}`);
    this.name = "SeedFormatError";
    this.file = file;
    this.line = line;
  }
}

export type SeedReturnRow = {
  competence: Competence;
  assetClass: ReturnSeries;
  value: number;
};
export type SeedSelicRow = { date: CivilDate; value: string };

const DECIMAL_PATTERN = /^-?[0-9]+(\.[0-9]+)?([eE][+-]?[0-9]+)?$/;
const SELIC_VALUE_PATTERN = /^[0-9]{1,4}(\.[0-9]{1,2})?$/;

/** Separa as linhas, descarta as vazias do fim e recusa uma vazia no meio. */
function splitLines(content: string, file: string): string[] {
  const lines = content.split(/\r?\n/);
  while (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  const blank = lines.indexOf("");
  if (blank !== -1) throw new SeedFormatError(file, blank + 1);
  if (lines.length < 2) throw new SeedFormatError(file, 1);
  return lines;
}

function toCompetence(text: string): Competence | null {
  try {
    return parseCompetence(text);
  } catch {
    return null;
  }
}

/** Valida `dados_v1.csv` por inteiro e devolve uma linha por (competência, série). */
export function parseReturnsCsv(content: string): SeedReturnRow[] {
  const file = SEED_FILES.returns;
  const lines = splitLines(content, file);
  const header = lines[0]!.split(",");
  const expected = new Set<string>(RETURN_SERIES);
  const series = header.slice(1);
  if (
    header[0] !== "" ||
    series.length !== expected.size ||
    new Set(series).size !== expected.size ||
    !series.every((name) => expected.has(name))
  ) {
    throw new SeedFormatError(file, 1);
  }

  const rows: SeedReturnRow[] = [];
  const seen = new Set<string>();
  for (let index = 1; index < lines.length; index += 1) {
    const lineNumber = index + 1;
    const cells = lines[index]!.split(",");
    if (cells.length !== series.length + 1) {
      throw new SeedFormatError(file, lineNumber);
    }
    const competence = toCompetence(cells[0]!);
    if (
      competence === null ||
      competence !== cells[0] ||
      seen.has(competence)
    ) {
      throw new SeedFormatError(file, lineNumber);
    }
    seen.add(competence);
    series.forEach((name, column) => {
      const text = cells[column + 1]!;
      const value = Number(text);
      if (
        !DECIMAL_PATTERN.test(text) ||
        !Number.isFinite(value) ||
        value <= -1
      ) {
        throw new SeedFormatError(file, lineNumber);
      }
      rows.push({ competence, assetClass: name as ReturnSeries, value });
    });
  }
  return rows;
}

/** Valida `selic_meta_diaria.csv` por inteiro; o valor fica como texto (`numeric(6,2)`). */
export function parseSelicCsv(content: string): SeedSelicRow[] {
  const file = SEED_FILES.selic;
  const lines = splitLines(content, file);
  if (lines[0] !== ",selic") throw new SeedFormatError(file, 1);

  const rows: SeedSelicRow[] = [];
  const seen = new Set<string>();
  for (let index = 1; index < lines.length; index += 1) {
    const lineNumber = index + 1;
    const cells = lines[index]!.split(",");
    const [date, value] = cells;
    if (
      cells.length !== 2 ||
      !isCivilDate(date!) ||
      seen.has(date!) ||
      !SELIC_VALUE_PATTERN.test(value!)
    ) {
      throw new SeedFormatError(file, lineNumber);
    }
    seen.add(date!);
    rows.push({ date: date!, value: value! });
  }
  return rows;
}

export type SeedResult = {
  monthlyReturns: { inserted: number; existing: number };
  selicTarget: { inserted: number; existing: number };
};

/**
 * Carrega a história dos dois arquivos em `monthly_returns` e `selic_target`,
 * numa transação só. Valida tudo antes de gravar; linha com a mesma chave não
 * é sobrescrita (`ON CONFLICT DO NOTHING`). Não toca em `source_freshness`.
 */
export async function seedHistory(input: {
  db: Database;
  returnsCsv: string;
  selicCsv: string;
}): Promise<SeedResult> {
  const returns = parseReturnsCsv(input.returnsCsv);
  const selic = parseSelicCsv(input.selicCsv);

  return input.db.transaction(async (tx) => {
    let insertedReturns = 0;
    for (let start = 0; start < returns.length; start += BATCH_SIZE) {
      const batch = returns.slice(start, start + BATCH_SIZE);
      const done = await tx
        .insert(monthlyReturns)
        .values(batch.map((row) => ({ ...row, source: SEED_SOURCE })))
        .onConflictDoNothing()
        .returning({ competence: monthlyReturns.competence });
      insertedReturns += done.length;
    }
    let insertedSelic = 0;
    for (let start = 0; start < selic.length; start += BATCH_SIZE) {
      const batch = selic.slice(start, start + BATCH_SIZE);
      const done = await tx
        .insert(selicTarget)
        .values(batch)
        .onConflictDoNothing()
        .returning({ date: selicTarget.date });
      insertedSelic += done.length;
    }
    return {
      monthlyReturns: {
        inserted: insertedReturns,
        existing: returns.length - insertedReturns,
      },
      selicTarget: {
        inserted: insertedSelic,
        existing: selic.length - insertedSelic,
      },
    };
  });
}
