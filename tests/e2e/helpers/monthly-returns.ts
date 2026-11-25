import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

// O `pg` é dependência do app; o helper o carrega de lá, como o executor do e2e.
const require = createRequire(
  resolve(__dirname, "../../../apps/web/package.json"),
);

const FIXTURE = resolve(
  __dirname,
  "../../../packages/core/test/fixtures/dados_v1.csv",
);
const ASSET_CLASSES = ["CDI", "IMAB5", "IBOV", "IMAB5P", "IRFM", "GLOBAL"];

/** Competências e retornos das seis classes de `dados_v1.csv`, em colunas. */
function fixtureColumns() {
  const [header, ...lines] = readFileSync(FIXTURE, "utf-8")
    .trim()
    .split("\n")
    .map((line) => line.split(","));
  const rows = lines.flatMap((line) =>
    ASSET_CLASSES.map((assetClass) => ({
      competence: line[0]!,
      assetClass,
      value: Number(line[header!.indexOf(assetClass)]),
    })),
  );
  return {
    competences: rows.map((row) => row.competence),
    assetClasses: rows.map((row) => row.assetClass),
    values: rows.map((row) => row.value),
  };
}

async function withClient<T>(
  run: (client: import("pg").Client) => Promise<T>,
): Promise<T> {
  const url = process.env.DATABASE_URL;
  if (!url || !new URL(url).pathname.endsWith("/ankyra_e2e")) {
    throw new Error("O helper dos retornos só roda contra o banco ankyra_e2e.");
  }
  const { Client } = require("pg") as typeof import("pg");
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
}

/**
 * Grava na base descartável do e2e os retornos mensais da fixture de referência
 * (jan/2012 a out/2026), para a Carteira calcular o risco (RN-19).
 */
export async function seedMonthlyReturns(): Promise<void> {
  const { competences, assetClasses, values } = fixtureColumns();
  await withClient((client) =>
    client.query(
      `INSERT INTO monthly_returns (competence, asset_class, value, source)
       SELECT competence, asset_class, value, 'anbima'
       FROM unnest($1::text[], $2::text[], $3::float8[])
         AS seed (competence, asset_class, value)
       ON CONFLICT (competence, asset_class)
       DO UPDATE SET value = excluded.value, source = excluded.source`,
      [competences, assetClasses, values],
    ),
  );
}

/** Desfaz `seedMonthlyReturns`, apagando só as chaves da fixture. */
export async function removeMonthlyReturns(): Promise<void> {
  const { competences, assetClasses } = fixtureColumns();
  await withClient((client) =>
    client.query(
      `DELETE FROM monthly_returns
       WHERE (competence, asset_class) IN
         (SELECT * FROM unnest($1::text[], $2::text[]))`,
      [competences, assetClasses],
    ),
  );
}
