import { createRequire } from "node:module";
import { resolve } from "node:path";

// O `pg` é dependência do app; o helper o carrega de lá, como o executor do e2e.
const require = createRequire(
  resolve(__dirname, "../../../apps/web/package.json"),
);

/** Hoje em America/Sao_Paulo, como data civil `AAAA-MM-DD`. */
export function todayCivilDate(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
  }).format(new Date());
}

async function withClient<T>(
  run: (client: import("pg").Client) => Promise<T>,
): Promise<T> {
  const url = process.env.DATABASE_URL;
  if (!url || !new URL(url).pathname.endsWith("/ankyra_e2e")) {
    throw new Error("O helper da Selic só roda contra o banco ankyra_e2e.");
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
 * Grava na base descartável do e2e um ponto da meta Selic com a data de hoje,
 * para a série cobrir o último dia de `fim` (RN-23). Sem mudança de valor, o
 * estado do sinal é "dentro". Nunca roda contra a base de desenvolvimento: o
 * executor do e2e define `DATABASE_URL` para o banco `ankyra_e2e`.
 */
export async function seedSelicToday(): Promise<void> {
  await withClient((client) =>
    client.query(
      `INSERT INTO selic_target (date, value) VALUES ($1, '14.50')
       ON CONFLICT (date) DO UPDATE SET value = excluded.value`,
      [todayCivilDate()],
    ),
  );
}

/** Desfaz `seedSelicToday`, para os outros testes do e2e partirem da base vazia. */
export async function removeSelicToday(): Promise<void> {
  await withClient((client) =>
    client.query(`DELETE FROM selic_target WHERE date = $1`, [
      todayCivilDate(),
    ]),
  );
}
