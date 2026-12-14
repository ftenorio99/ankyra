import { defineConfig, devices } from "@playwright/test";

// Rodado por `node tests/e2e/run.mjs smoke critical responsive`, que prepara o banco e o build antes.
const port = process.env.E2E_PORT ?? "3200";
const baseURL = `http://localhost:${port}`;

export default defineConfig({
  testDir: ".",
  // As telas só rodam pelo `make screenshots` (playwright.telas.config.ts).
  testIgnore: "**/telas/**",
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
      // Fumaça, posições, carteira e Perfil.
      name: "smoke",
      testMatch:
        /(smoke|positions|portfolio|perfil|open-finance|zz-mapping-review|zz-open-finance-sync|zz-open-finance-accounts|zz-open-finance-loans|zz-webhook-events|zz-finances)\.spec\.ts$/,
      use: { ...devices["Desktop Chrome"] },
    },
    {
      // Fluxos críticos (docs/qa/estrategia-de-testes.md) e acessibilidade.
      name: "critical",
      testMatch:
        /(today|plan|month-close|signals|evolution|learn|glossary|why-links|accessibility|zz-plan-suggestion)\.spec\.ts$/,
      use: { ...devices["Desktop Chrome"] },
    },
    {
      // Sem rolagem horizontal nas telas (RNF-07).
      name: "responsive",
      testMatch: /responsive\.spec\.ts$/,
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
