import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb, getPool, type Database } from "../../db/client";
import { selicTarget } from "../../db/schema";
import {
  SEED_FILES,
  SEED_SOURCE,
  SeedFormatError,
  parseReturnsCsv,
  parseSelicCsv,
  seedHistory,
} from "./history-seed";

const db = getDb();

const readFixture = (name: string): string =>
  readFileSync(
    fileURLToPath(
      new URL(
        `../../../../../packages/core/test/fixtures/${name}`,
        import.meta.url,
      ),
    ),
    "utf8",
  );

const returnsCsv = readFixture(SEED_FILES.returns);
const selicCsv = readFixture(SEED_FILES.selic);

const HEADER = ",IRFM,IMAB5,IMAB5P,CDI,USD,IBOV,GLOBAL";
const ROW = "2026-01,0.01,0.02,0.03,0.04,0.05,0.06,0.07";

type Dump = {
  returns: Array<Record<string, unknown>>;
  selic: Array<Record<string, unknown>>;
  freshness: Array<Record<string, unknown>>;
};

async function dump(): Promise<Dump> {
  const returns = await db.execute(
    sql`SELECT competence, asset_class, value, source FROM monthly_returns ORDER BY competence, asset_class`,
  );
  const selic = await db.execute(
    sql`SELECT date::text AS date, value::text AS value FROM selic_target ORDER BY date`,
  );
  const freshness = await db.execute(
    sql`SELECT * FROM source_freshness ORDER BY source`,
  );
  return {
    returns: returns.rows,
    selic: selic.rows,
    freshness: freshness.rows,
  };
}

function formatError(run: () => unknown): SeedFormatError {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(SeedFormatError);
    return error as SeedFormatError;
  }
  throw new Error("esperava um erro de formato");
}

beforeEach(async () => {
  await db.execute(sql`DELETE FROM monthly_returns`);
  await db.execute(sql`DELETE FROM selic_target`);
  await db.execute(sql`DELETE FROM source_freshness`);
});

afterAll(async () => {
  await getPool().end();
});

describe("parseReturnsCsv (CA6)", () => {
  it("lê os 178 meses × 7 séries do arquivo real", () => {
    expect(parseReturnsCsv(returnsCsv)).toHaveLength(178 * 7);
  });

  it.each([
    [
      "cabeçalho sem USD",
      ",IRFM,IMAB5,IMAB5P,CDI,IBOV,GLOBAL,GLOBAL\n" + ROW,
      1,
    ],
    [
      "cabeçalho com CDI duas vezes",
      ",IRFM,IMAB5,IMAB5P,CDI,CDI,IBOV,GLOBAL\n" + ROW,
      1,
    ],
    ["cabeçalho com a 1ª célula preenchida", "x" + HEADER + "\n" + ROW, 1],
    [
      "linha com 7 células",
      HEADER + "\n2026-01,0.01,0.02,0.03,0.04,0.05,0.06",
      2,
    ],
    [
      "competência 2026-13",
      HEADER + "\n2026-13,0.01,0.02,0.03,0.04,0.05,0.06,0.07",
      2,
    ],
    ["competência repetida", `${HEADER}\n${ROW}\n${ROW}`, 3],
    ["célula vazia", HEADER + "\n2026-01,0.01,,0.03,0.04,0.05,0.06,0.07", 2],
    ["valor -1", HEADER + "\n2026-01,-1,0.02,0.03,0.04,0.05,0.06,0.07", 2],
    [
      "valor Infinity",
      HEADER + "\n2026-01,0.01,Infinity,0.03,0.04,0.05,0.06,0.07",
      2,
    ],
    [
      "linha vazia no meio",
      `${HEADER}\n${ROW}\n\n2026-02,0.01,0.02,0.03,0.04,0.05,0.06,0.07`,
      3,
    ],
    ["só o cabeçalho", HEADER, 1],
  ])("recusa %s", (_name, content, line) => {
    const error = formatError(() => parseReturnsCsv(content));
    expect(error.file).toBe("dados_v1.csv");
    expect(error.line).toBe(line);
  });

  it("aceita -0.99, notação científica e linhas vazias no fim", () => {
    const rows = parseReturnsCsv(
      `${HEADER}\n2026-01,-0.99,1.2e-05,0.03,0.04,0.05,0.06,0.07\n\n\n`,
    );
    expect(rows).toHaveLength(7);
    expect(rows[0]!.value).toBe(-0.99);
    expect(rows[1]!.value).toBe(1.2e-5);
  });
});

describe("parseSelicCsv (CA7)", () => {
  it("lê os 6.152 dias do arquivo real", () => {
    expect(parseSelicCsv(selicCsv)).toHaveLength(6152);
  });

  it.each([
    ["cabeçalho ,meta", ",meta\n2026-01-01,10.00", 1],
    ["data 2026-02-30", ",selic\n2026-02-30,10.00", 2],
    ["data repetida", ",selic\n2026-01-01,10.00\n2026-01-01,10.00", 3],
    ["valor 12.345", ",selic\n2026-01-01,12.345", 2],
    ["valor 12345.00", ",selic\n2026-01-01,12345.00", 2],
    ["valor vazio", ",selic\n2026-01-01,", 2],
    ["só o cabeçalho", ",selic", 1],
  ])("recusa %s", (_name, content, line) => {
    const error = formatError(() => parseSelicCsv(content));
    expect(error.file).toBe("selic_meta_diaria.csv");
    expect(error.line).toBe(line);
  });

  it("aceita fim de linha \\r\\n e guarda o valor como texto", () => {
    expect(
      parseSelicCsv(",selic\r\n2026-01-01,8.75\r\n2026-01-02,10\r\n"),
    ).toEqual([
      { date: "2026-01-01", value: "8.75" },
      { date: "2026-01-02", value: "10" },
    ]);
  });
});

describe("seedHistory", () => {
  it("CA1 e CA2: grava tudo sem arredondar", async () => {
    const result = await seedHistory({ db, returnsCsv, selicCsv });
    expect(result).toEqual({
      monthlyReturns: { inserted: 1246, existing: 0 },
      selicTarget: { inserted: 6152, existing: 0 },
    });

    const data = await dump();
    expect(data.returns).toHaveLength(1246);
    expect(data.returns.every((row) => row.source === SEED_SOURCE)).toBe(true);
    expect(data.returns[0]!.competence).toBe("2012-01");
    expect(data.returns.at(-1)!.competence).toBe("2026-10");
    expect(data.selic).toHaveLength(6152);
    expect(data.selic[0]!.date).toBe("2010-01-01");
    expect(data.selic.at(-1)!.date).toBe("2026-11-04");

    const stored = new Map(
      data.returns.map((row) => [
        `${row.competence}|${row.asset_class}`,
        row.value,
      ]),
    );
    for (const row of parseReturnsCsv(returnsCsv)) {
      expect(stored.get(`${row.competence}|${row.assetClass}`)).toBe(row.value);
    }
    const lines = returnsCsv.trim().split(/\r?\n/);
    const names = lines[0]!.split(",").slice(1);
    for (const line of lines.slice(1)) {
      const cells = line.split(",");
      names.forEach((name, column) => {
        expect(stored.get(`${cells[0]}|${name}`)).toBe(
          Number(cells[column + 1]),
        );
      });
    }

    const storedSelic = new Map(data.selic.map((row) => [row.date, row.value]));
    for (const line of selicCsv.trim().split(/\r?\n/).slice(1)) {
      const [date, value] = line.split(",");
      expect(Number(storedSelic.get(date))).toBe(Number(value));
    }
    expect(storedSelic.get("2010-01-01")).toBe("8.75");
  });

  it("CA3: a segunda execução não muda nada", async () => {
    await seedHistory({ db, returnsCsv, selicCsv });
    const first = await dump();
    const second = await seedHistory({ db, returnsCsv, selicCsv });
    expect(second).toEqual({
      monthlyReturns: { inserted: 0, existing: 1246 },
      selicTarget: { inserted: 0, existing: 6152 },
    });
    expect(await dump()).toEqual(first);
  });

  it("CA4: não sobrescreve linhas já gravadas", async () => {
    await db.execute(sql`INSERT INTO monthly_returns (competence, asset_class, value, source)
      VALUES ('2026-10', 'CDI', 0.5, 'cdi'), ('2026-11', 'CDI', 0.01, 'cdi')`);
    await db.execute(
      sql`INSERT INTO selic_target (date, value) VALUES ('2026-11-04', '15.00')`,
    );

    const result = await seedHistory({ db, returnsCsv, selicCsv });
    expect(result).toEqual({
      monthlyReturns: { inserted: 1245, existing: 1 },
      selicTarget: { inserted: 6151, existing: 1 },
    });

    const data = await dump();
    const pick = (competence: string) =>
      data.returns.find(
        (row) => row.competence === competence && row.asset_class === "CDI",
      );
    expect(pick("2026-10")).toMatchObject({ value: 0.5, source: "cdi" });
    expect(pick("2026-11")).toMatchObject({ value: 0.01, source: "cdi" });
    expect(data.returns).toHaveLength(1247);
    expect(data.selic.find((row) => row.date === "2026-11-04")!.value).toBe(
      "15.00",
    );
    expect(data.selic).toHaveLength(6152);
  });

  it("CA5: erro de formato não grava nada nas duas tabelas", async () => {
    const lines = returnsCsv.split("\n");
    const cells = lines[49]!.split(",");
    cells[2] = "abc";
    lines[49] = cells.join(",");

    const failure = await seedHistory({
      db,
      returnsCsv: lines.join("\n"),
      selicCsv,
    }).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(SeedFormatError);
    expect(failure).toMatchObject({ file: "dados_v1.csv", line: 50 });
    const data = await dump();
    expect(data.returns).toHaveLength(0);
    expect(data.selic).toHaveLength(0);
  });

  it("CA8: falha do banco no 2º lote da Selic desfaz a transação", async () => {
    const failing = new Proxy(db, {
      get(target, prop, receiver) {
        if (prop !== "transaction") return Reflect.get(target, prop, receiver);
        return (run: (tx: unknown) => Promise<unknown>) =>
          target.transaction(async (tx) => {
            let selicBatches = 0;
            const guarded = new Proxy(tx, {
              get(inner, innerProp, innerReceiver) {
                if (innerProp !== "insert") {
                  return Reflect.get(inner, innerProp, innerReceiver);
                }
                return (table: unknown) => {
                  if (table === selicTarget && ++selicBatches === 2) {
                    throw new Error("falha simulada");
                  }
                  return inner.insert(table as typeof selicTarget);
                };
              },
            });
            return run(guarded);
          });
      },
    }) as Database;

    await expect(
      seedHistory({ db: failing, returnsCsv, selicCsv }),
    ).rejects.toThrow("falha simulada");
    const data = await dump();
    expect(data.returns).toHaveLength(0);
    expect(data.selic).toHaveLength(0);
  });

  it("CA9: não toca em source_freshness", async () => {
    await db.execute(sql`INSERT INTO source_freshness (source, last_success_at, covers_until)
      VALUES ('cdi', '2026-11-01T10:00:00Z', '2026-10-31')`);
    const before = (await dump()).freshness;
    await seedHistory({ db, returnsCsv, selicCsv });
    const after = (await dump()).freshness;
    expect(before).toHaveLength(1);
    expect(after).toEqual(before);
  });
});
