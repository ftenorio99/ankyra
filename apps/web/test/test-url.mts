/** URL do banco de testes: o mesmo servidor do DATABASE_URL, no banco `ancora_test`. */
export function testDatabaseUrl(
  env: Record<string, string | undefined> = process.env,
): string {
  const url = new URL(
    env.DATABASE_URL ?? "postgres://ancora:ancora@localhost:5432/ancora",
  );
  url.pathname = "/ancora_test";
  return url.toString();
}
