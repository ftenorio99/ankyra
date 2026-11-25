import { createRequire } from "node:module";
import { resolve } from "node:path";
import { todayCivilDate } from "./selic";

// O `pg` é dependência do app; o helper o carrega de lá, como o executor do e2e.
const require = createRequire(
  resolve(__dirname, "../../../apps/web/package.json"),
);

async function withClient<T>(
  run: (client: import("pg").Client) => Promise<T>,
): Promise<T> {
  const url = process.env.DATABASE_URL;
  if (!url || !new URL(url).pathname.endsWith("/ankyra_e2e")) {
    throw new Error("O helper do Focus só roda contra o banco ankyra_e2e.");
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
 * Grava na base descartável do e2e uma pesquisa Focus com a data de hoje, só com
 * reuniões de um ano que o calendário do Copom não tem: todas ficam por vir em
 * qualquer data de execução. A próxima sai 13,75% e a oitava, 11,125%.
 */
export async function seedFocusSurvey(): Promise<void> {
  const medians = ["13.75", "13.5", "13", "12.5", "12", "11.75", "11.5"];
  medians.push("11.125");
  await withClient(async (client) => {
    for (const [index, median] of medians.entries()) {
      await client.query(
        `INSERT INTO focus_selic (survey_date, meeting, median) VALUES ($1, $2, $3)
         ON CONFLICT (survey_date, meeting) DO UPDATE SET median = excluded.median`,
        [todayCivilDate(), `R${index + 1}/2099`, median],
      );
    }
  });
}

/** Desfaz `seedFocusSurvey`, para os outros testes do e2e partirem da base vazia. */
export async function removeFocusSurvey(): Promise<void> {
  await withClient((client) =>
    client.query(`DELETE FROM focus_selic WHERE survey_date = $1`, [
      todayCivilDate(),
    ]),
  );
}
