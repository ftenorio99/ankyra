import { createRequire } from "node:module";
import { resolve } from "node:path";

// O `pg` é dependência do app; o helper o carrega de lá, como o executor do e2e.
const require = createRequire(
  resolve(__dirname, "../../../apps/web/package.json"),
);

/**
 * Roda uma consulta nas leituras da base descartável do e2e. Nunca roda contra
 * a base de desenvolvimento.
 */
async function query(text: string, values: unknown[] = []) {
  const url = process.env.DATABASE_URL;
  if (!url || !new URL(url).pathname.endsWith("/ankyra_e2e")) {
    throw new Error("O helper de lições só roda contra o banco ankyra_e2e.");
  }
  const { Client } = require("pg") as typeof import("pg");
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    return await client.query(text, values);
  } finally {
    await client.end();
  }
}

export async function removeLessonReads(): Promise<void> {
  await query("DELETE FROM lesson_reads");
}

/** Marca as lições como lidas para o usuário do e2e, que já precisa existir. */
export async function seedLessonReads(slugs: string[]): Promise<void> {
  const result = await query(
    `INSERT INTO lesson_reads (user_id, lesson_slug, read_at)
     SELECT "user".id, slug, now() FROM "user", unnest($1::text[]) AS slug`,
    [slugs],
  );
  if (result.rowCount !== slugs.length) {
    throw new Error("Entre no app antes de semear as lições lidas.");
  }
}

export async function countLessonReads(): Promise<number> {
  const result = await query("SELECT count(*)::int AS total FROM lesson_reads");
  return (result.rows[0] as { total: number }).total;
}
