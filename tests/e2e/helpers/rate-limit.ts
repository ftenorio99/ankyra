import { createRequire } from "node:module";
import { resolve } from "node:path";

// O `pg` é dependência do app; o helper o carrega de lá, como o executor do e2e.
const require = createRequire(
  resolve(__dirname, "../../../apps/web/package.json"),
);

/**
 * Zera o limite de tentativas de entrada (5 por minuto, na tabela `rate_limit`
 * do Better Auth). A suíte entra em cada arquivo, e o arquivo que roda depois
 * dos outros pode passar do limite. Nunca roda contra a base de desenvolvimento.
 */
export async function clearSignInRateLimit(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url || !new URL(url).pathname.endsWith("/ankyra_e2e")) {
    throw new Error(
      "O helper do limite de entradas só roda contra o banco ankyra_e2e.",
    );
  }
  const { Client } = require("pg") as typeof import("pg");
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await client.query("DELETE FROM rate_limit");
  } finally {
    await client.end();
  }
}
