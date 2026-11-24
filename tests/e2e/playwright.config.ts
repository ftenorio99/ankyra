import { defineConfig, devices } from "@playwright/test";

// Rodado por `node tests/e2e/run.mjs smoke`, que prepara o banco e o build antes.
const port = process.env.E2E_PORT ?? "3200";
const baseURL = `http://localhost:${port}`;

export default defineConfig({
  testDir: ".",
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL,
    locale: "pt-BR",
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "smoke",
      // O alvo `make e2e` roda este projeto: fumaça, posições, carteira, plano, fechamento do mês, o Perfil, a tela Hoje e os Sinais.
      testMatch:
        /(smoke|positions|portfolio|plan|month-close|perfil|today|signals)\.spec\.ts$/,
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    // O Next procura o build (.next) na pasta do app.
    command: `node scripts/next-with-env.mjs start -p ${port}`,
    cwd: "../../apps/web",
    url: `${baseURL}/api/saude`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
