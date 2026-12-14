import { resolve } from "node:path";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { E2E_USER, signIn } from "../helpers/auth";
import {
  type FinancesScenario,
  clearOpenFinanceAccounts,
  seedFinancesScenario,
} from "../helpers/open-finance";
import { clearSignInRateLimit } from "../helpers/rate-limit";

/** Capturas da tela Finanças (SPEC-118), nos temas claro e escuro. */

async function shot(page: Page, testInfo: TestInfo, state: string) {
  await page.screenshot({
    path: resolve(
      __dirname,
      `../../../screenshots/financas--${state}--${testInfo.project.name}.png`,
    ),
    fullPage: true,
  });
}

async function setTheme(page: Page, value: "dark" | "light") {
  const { hostname } = new URL(page.url());
  await page
    .context()
    .addCookies([{ name: "theme", value, domain: hostname, path: "/" }]);
}

test.beforeEach(async ({ page }) => {
  await clearSignInRateLimit();
  await clearOpenFinanceAccounts(E2E_USER.email);
  await signIn(page);
});

test.afterEach(async () => {
  await clearOpenFinanceAccounts(E2E_USER.email);
});

const STATES: {
  state: string;
  scenario: FinancesScenario | null;
  heading: string;
  dark: boolean;
}[] = [
  { state: "estavel", scenario: "stable", heading: "Estável.", dark: true },
  { state: "atencao", scenario: "attention", heading: "Atenção.", dark: true },
  { state: "incompleto", scenario: null, heading: "Incompleto.", dark: true },
  {
    state: "recursos-pendentes",
    scenario: "resources-pending",
    // Empréstimos em falha com dados de 1 dia: a parcela continua no total
    // (RN-28, tolerância de 7 dias), então nenhum alerta muda o estado.
    heading: "Estável.",
    dark: false,
  },
];

for (const { state, scenario, heading, dark } of STATES) {
  test(`financas ${state}`, async ({ page }, testInfo) => {
    if (scenario !== null) {
      await seedFinancesScenario(E2E_USER.email, scenario);
    }
    for (const theme of dark
      ? (["light", "dark"] as const)
      : (["light"] as const)) {
      await setTheme(page, theme);
      await page.goto("/financas");
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(
        page.getByRole("heading", { level: 1, name: heading }),
      ).toBeVisible();
      await shot(page, testInfo, theme === "dark" ? `${state}-escuro` : state);
    }
  });
}
