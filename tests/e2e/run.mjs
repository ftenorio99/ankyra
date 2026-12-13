// Executor de ponta a ponta. Uso: `node tests/e2e/run.mjs smoke critical responsive` (um ou mais modos, numa só preparação).
// Sobe um Postgres isolado (ou usa E2E_DATABASE_URL, no CI), recria o banco `ankyra_e2e`,
// aplica as migrações, constrói o app e roda o Playwright contra `next start`.
// Nunca toca o banco de desenvolvimento. Sai com código diferente de zero se qualquer passo falhar.
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const root = resolve(here, "../..");
const web = resolve(root, "apps/web");
const compose = ["compose", "-f", resolve(here, "docker-compose.yml")];
// `telas` grava os screenshots, com configuração própria do Playwright: roda sozinho.
const MODES = ["smoke", "critical", "responsive", "telas"];
const E2E_DB = "ankyra_e2e";
const PORT = process.env.E2E_PORT ?? "3200";

const modes = process.argv.slice(2);
const unknown = modes.find((mode) => !MODES.includes(mode));
if (modes.length === 0 || unknown !== undefined) {
  console.error(
    `Modo desconhecido: ${unknown ?? "(nenhum)"}. Modos: ${MODES.join(", ")}.`,
  );
  process.exit(2);
}

function run(command, args, options = {}) {
  console.log(`\n> ${command} ${args.join(" ")}`);
  const result = spawnSync(command, args, { stdio: "inherit", ...options });
  if (result.status !== 0) {
    throw new Error(`${command} saiu com ${result.status ?? result.signal}`);
  }
}

async function recreateDatabase(adminUrl) {
  // O `pg` é dependência do app; o executor o carrega de lá.
  const { Client } = createRequire(resolve(web, "package.json"))("pg");
  const client = new Client({ connectionString: adminUrl });
  await client.connect();
  try {
    await client.query(`DROP DATABASE IF EXISTS ${E2E_DB} WITH (FORCE)`);
    await client.query(`CREATE DATABASE ${E2E_DB}`);
  } finally {
    await client.end();
  }
  const url = new URL(adminUrl);
  url.pathname = `/${E2E_DB}`;
  return url.toString();
}

const screens = modes.includes("telas");
if (screens && modes.length > 1) {
  console.error("O modo telas não combina com outros modos.");
  process.exit(2);
}

const ownDatabase = !process.env.E2E_DATABASE_URL;
let exitCode = 0;
try {
  if (ownDatabase) {
    run("docker", [...compose, "up", "-d", "--wait"]);
  }
  const adminUrl =
    process.env.E2E_DATABASE_URL ??
    "postgres://ankyra:ankyra@localhost:55432/ankyra";
  const databaseUrl = await recreateDatabase(adminUrl);
  const env = {
    ...process.env,
    DATABASE_URL: databaseUrl,
    BETTER_AUTH_URL: `http://localhost:${PORT}`,
    BETTER_AUTH_SECRET:
      process.env.BETTER_AUTH_SECRET ??
      "segredo-do-e2e-segredo-do-e2e-0123456789",
    E2E_PORT: PORT,
    NODE_ENV: "production",
    // O widget da Pluggy vira um duplo controlado no e2e (SPEC-82, CA14).
    NEXT_PUBLIC_FAKE_CONNECT: "1",
    PLUGGY_WEBHOOK_SECRET:
      process.env.PLUGGY_WEBHOOK_SECRET ?? "whsec_e2e_test_secret_0123456789",
    PLUGGY_CLIENT_ID: process.env.PLUGGY_CLIENT_ID ?? "e2e-client-id",
    PLUGGY_CLIENT_SECRET:
      process.env.PLUGGY_CLIENT_SECRET ?? "e2e-client-secret",
    // Endereço local que recusa conexão: o que chama a Pluggy no e2e (como o
    // reprocessamento da SPEC-119) falha rápido e sem rede externa.
    PLUGGY_API_BASE_URL: "http://127.0.0.1:9",
  };
  run("npm", ["run", "db:migrate", "-w", "@ankyra/web"], { cwd: root, env });
  run("npm", ["run", "build", "-w", "@ankyra/web"], { cwd: root, env });
  run(
    "npx",
    [
      "playwright",
      "test",
      "--config",
      resolve(
        here,
        screens ? "playwright.telas.config.ts" : "playwright.config.ts",
      ),
      ...(screens ? [] : modes.flatMap((mode) => ["--project", mode])),
    ],
    { cwd: root, env },
  );
} catch (error) {
  console.error(`\nFalha no e2e ${modes.join(" ")}: ${error.message}`);
  exitCode = 1;
} finally {
  if (ownDatabase) {
    spawnSync("docker", [...compose, "down", "-v"], { stdio: "inherit" });
  }
}
process.exit(exitCode);
