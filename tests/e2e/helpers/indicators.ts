import { createRequire } from "node:module";
import { resolve } from "node:path";

// O `pg` é dependência do app; o helper o carrega de lá, como o executor do e2e.
const require = createRequire(
  resolve(__dirname, "../../../apps/web/package.json"),
);

async function withClient<T>(
  run: (client: import("pg").Client) => Promise<T>,
): Promise<T> {
  const url = process.env.DATABASE_URL;
  if (!url || !new URL(url).pathname.endsWith("/ankyra_e2e")) {
    throw new Error(
      "O helper dos indicadores só roda contra o banco ankyra_e2e.",
    );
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
 * Grava na base descartável do e2e o termômetro: o dólar de outubro de 2026
 * (R$ 5,44 depois do arredondamento) e o IPCA em 12 meses de setembro de 2026
 * (4,58%).
 */
export async function seedIndicators(): Promise<void> {
  await withClient(async (client) => {
    await client.query(
      `INSERT INTO market_indicators (competence, indicator, value, source) VALUES
         ('2026-10', 'USD_BRL', 5.4350, 'ptax'),
         ('2026-09', 'IPCA_12M', 4.5800, 'ipca')
       ON CONFLICT (competence, indicator) DO UPDATE SET value = excluded.value`,
    );
  });
}

/** Esvazia o termômetro da base do e2e: o estado em que a tela não tem dado. */
export async function removeIndicators(): Promise<void> {
  await withClient((client) => client.query(`DELETE FROM market_indicators`));
}
