import { Client } from "pg";
import { runMigrations } from "../src/db/migrate";
import { testDatabaseUrl } from "./test-url.mts";

const testDb = "ankyra_test";

/** Cria o banco `ankyra_test` se faltar e aplica as migrações nele. */
export default async function setup() {
  const testUrl = testDatabaseUrl();
  const adminUrl = new URL(testUrl);
  adminUrl.pathname = "/postgres";

  const admin = new Client({ connectionString: adminUrl.toString() });
  try {
    await admin.connect();
  } catch {
    throw new Error(
      "Não foi possível conectar ao Postgres. Rode `make db-up` e tente de novo.",
    );
  }
  try {
    const found = await admin.query(
      "SELECT 1 FROM pg_database WHERE datname = $1",
      [testDb],
    );
    if (found.rowCount === 0) {
      await admin.query(`CREATE DATABASE ${testDb}`);
    }
  } finally {
    await admin.end();
  }
  await runMigrations(testUrl);
}
