import { createRequire } from "node:module";
import { resolve } from "node:path";

// O `pg` é dependência do app; o helper o carrega de lá, como o executor do e2e.
const require = createRequire(
  resolve(__dirname, "../../../apps/web/package.json"),
);

/**
 * Apaga os fechamentos da base descartável do e2e. O gatilho do banco recusa
 * alterações, mas não exclusões: a limpeza passa pelo `DELETE`. Nunca roda
 * contra a base de desenvolvimento.
 */
export async function removeMonthCloses(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url || !new URL(url).pathname.endsWith("/ankyra_e2e")) {
    throw new Error(
      "O helper de fechamentos só roda contra o banco ankyra_e2e.",
    );
  }
  const { Client } = require("pg") as typeof import("pg");
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await client.query("DELETE FROM month_closes");
  } finally {
    await client.end();
  }
}
