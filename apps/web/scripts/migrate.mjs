// Aplica as migrações de `apps/web/drizzle` antes de o servidor subir (SPEC-92).
// Roda dentro da imagem de produção, onde não há `drizzle-kit` nem TypeScript.
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

const here = fileURLToPath(new URL(".", import.meta.url));

/** Pasta das migrações: `MIGRATIONS_DIR` na imagem, `apps/web/drizzle` no repositório. */
export function migrationsFolder(env = process.env) {
  return env.MIGRATIONS_DIR || resolve(here, "../drizzle");
}

/**
 * Aplica as migrações pendentes. Idempotente. Rejeita sem `DATABASE_URL` ou se o banco
 * recusar; a mensagem de erro nunca inclui a URL (que tem a senha).
 */
export async function runMigrations(env = process.env) {
  const connectionString = env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL não definida.");
  }
  const pool = new pg.Pool({
    connectionString,
    max: 1,
    connectionTimeoutMillis: 10_000,
  });
  try {
    await migrate(drizzle({ client: pool }), {
      migrationsFolder: migrationsFolder(env),
    });
  } finally {
    await pool.end();
  }
}

const isMain =
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  try {
    await runMigrations();
    console.log("Migrações aplicadas.");
  } catch (error) {
    const code =
      error && typeof error === "object" && "code" in error
        ? ` (${error.code})`
        : "";
    console.error(`Falha ao aplicar as migrações${code}.`);
    process.exit(1);
  }
}
