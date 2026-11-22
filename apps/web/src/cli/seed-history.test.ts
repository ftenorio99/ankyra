import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb, getPool } from "../db/client";
import { runSeedCli } from "./seed-history";

const db = getDb();
const MARKER = "MARCADOR-SECRETO";
const HEADER = ",IRFM,IMAB5,IMAB5P,CDI,USD,IBOV,GLOBAL";

const real = (name: string): string =>
  readFileSync(
    fileURLToPath(
      new URL(
        `../../../../packages/core/test/fixtures/${name}`,
        import.meta.url,
      ),
    ),
    "utf8",
  );

async function run(overrides: {
  env?: Record<string, string | undefined>;
  files?: Record<string, string>;
  readError?: boolean;
}) {
  const lines: string[] = [];
  const files: Record<string, string> = {
    "dados_v1.csv": real("dados_v1.csv"),
    "selic_meta_diaria.csv": real("selic_meta_diaria.csv"),
    ...overrides.files,
  };
  const code = await runSeedCli({
    env: overrides.env ?? { DATABASE_URL: `postgres://u:${MARKER}@h/db` },
    readFixture: async (name) => {
      if (overrides.readError) throw new Error(`/home/${MARKER}/${name}`);
      return files[name]!;
    },
    connect: () => ({ db, close: async () => undefined }),
    log: (line) => lines.push(line),
  });
  return { code, lines };
}

beforeEach(async () => {
  await db.execute(sql`DELETE FROM monthly_returns`);
  await db.execute(sql`DELETE FROM selic_target`);
});

afterAll(async () => {
  await getPool().end();
});

describe("runSeedCli (CA10)", () => {
  it("sem DATABASE_URL sai com 1", async () => {
    const { code, lines } = await run({ env: {} });
    expect(code).toBe(1);
    expect(lines).toEqual(["semente: falhou (sem-database-url)"]);
  });

  it("arquivo inexistente sai com 1 sem vazar o caminho", async () => {
    const { code, lines } = await run({ readError: true });
    expect(code).toBe(1);
    expect(lines).toEqual(["semente: falhou (arquivo)"]);
  });

  it("erro de formato sai com 1, com arquivo e linha, sem valores do CSV", async () => {
    const { code, lines } = await run({
      files: {
        "dados_v1.csv": `${HEADER}\n2026-01,0.01,${MARKER},0.03,0.04,0.05,0.06,0.07`,
      },
    });
    expect(code).toBe(1);
    expect(lines).toEqual([
      "semente: falhou (formato) arquivo=dados_v1.csv linha=2",
    ]);
    expect(lines.join("\n")).not.toContain(MARKER);
  });

  it("erro do banco sai com 1 e só o código", async () => {
    const lines: string[] = [];
    const code = await runSeedCli({
      env: { DATABASE_URL: `postgres://u:${MARKER}@h/db` },
      readFixture: async (name) => real(name),
      connect: () => {
        throw new Error(`connect ${MARKER}`);
      },
      log: (line) => lines.push(line),
    });
    expect(code).toBe(1);
    expect(lines).toEqual(["semente: falhou (banco)"]);
  });

  it("sucesso sai com 0 e uma linha de contagens", async () => {
    const { code, lines } = await run({});
    expect(code).toBe(0);
    expect(lines).toEqual([
      "semente: monthly_returns inseridas=1246 existentes=0; selic_target inseridas=6152 existentes=0",
    ]);
    expect(lines.join("\n")).not.toContain(MARKER);
  });
});
