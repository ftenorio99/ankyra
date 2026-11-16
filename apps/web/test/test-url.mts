/** URL do banco de testes: o mesmo servidor do DATABASE_URL, no banco `ankyra_test`. */
export function testDatabaseUrl(
  env: Record<string, string | undefined> = process.env,
): string {
  const url = new URL(
    env.DATABASE_URL ?? "postgres://ankyra:ankyra@localhost:5432/ankyra",
  );
  url.pathname = "/ankyra_test";
  return url.toString();
}
