import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import type { Database } from "../db/client";
import * as schema from "../db/schema";
import {
  SEED_FILES,
  SeedFormatError,
  seedHistory,
} from "../server/market-data/history-seed";

type SeedCliInput = {
  env: Record<string, string | undefined>;
  readFixture: (name: string) => Promise<string>;
  connect: (databaseUrl: string) => {
    db: Database;
    close: () => Promise<void>;
  };
  log: (line: string) => void;
};

/**
 * Comando `npm run dados:semente`. A saída só tem contagens e códigos curtos:
 * nunca valores das séries, caminhos, `DATABASE_URL` nem a mensagem crua do erro.
 */
export async function runSeedCli(input: SeedCliInput): Promise<0 | 1> {
  const fail = (code: string, detail = ""): 1 => {
    input.log(`semente: falhou (${code})${detail}`);
    return 1;
  };

  const databaseUrl = input.env.DATABASE_URL;
  if (!databaseUrl) return fail("sem-database-url");

  let returnsCsv: string;
  let selicCsv: string;
  try {
    returnsCsv = await input.readFixture(SEED_FILES.returns);
    selicCsv = await input.readFixture(SEED_FILES.selic);
  } catch {
    return fail("arquivo");
  }

  let connection: ReturnType<SeedCliInput["connect"]> | undefined;
  try {
    connection = input.connect(databaseUrl);
    const result = await seedHistory({
      db: connection.db,
      returnsCsv,
      selicCsv,
    });
    input.log(
      `semente: monthly_returns inseridas=${result.monthlyReturns.inserted} existentes=${result.monthlyReturns.existing}; ` +
        `selic_target inseridas=${result.selicTarget.inserted} existentes=${result.selicTarget.existing}`,
    );
    return 0;
  } catch (error) {
    if (error instanceof SeedFormatError) {
      return fail("formato", ` arquivo=${error.file} linha=${error.line}`);
    }
    return fail("banco");
  } finally {
    await connection?.close().catch(() => undefined);
  }
}

const FIXTURES_DIR = resolve(
  __dirname,
  "../../../../packages/core/test/fixtures",
);

// Só roda como comando (`tsx src/cli/seed-history.ts`), nunca ao ser importado pelos testes.
if (/seed-history\.ts$/.test(process.argv[1] ?? "")) {
  try {
    process.loadEnvFile(resolve(__dirname, "../../../../.env"));
  } catch {
    // Sem .env: as variáveis já vêm do ambiente.
  }
  void runSeedCli({
    env: process.env,
    readFixture: (name) => readFile(resolve(FIXTURES_DIR, name), "utf8"),
    connect: (databaseUrl) => {
      const pool = new Pool({ connectionString: databaseUrl, max: 1 });
      return {
        db: drizzle({ client: pool, schema }),
        close: () => pool.end(),
      };
    },
    log: (line) => console.log(line),
  }).then((code) => {
    process.exitCode = code;
  });
}
