import { resolve } from "node:path";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { E2E_USER, signIn } from "../helpers/auth";
import {
  clearOpenFinanceInvestments,
  seedOpenFinanceInvestments,
} from "../helpers/open-finance";
import { clearSignInRateLimit } from "../helpers/rate-limit";

async function shot(
  page: Page,
  testInfo: TestInfo,
  screen: string,
  state: string,
) {
  await page.screenshot({
    path: resolve(
      __dirname,
      `../../../screenshots/${screen}--${state}--${testInfo.project.name}.png`,
    ),
    fullPage: true,
  });
}

test.beforeEach(async ({ page }) => {
  await clearSignInRateLimit();
  await clearOpenFinanceInvestments(E2E_USER.email);
  await signIn(page);
});

test.afterEach(async () => {
  await clearOpenFinanceInvestments(E2E_USER.email);
});

test("revisao-mapeamento padrao", async ({ page }, testInfo) => {
  await seedOpenFinanceInvestments(E2E_USER.email, [
    {
      sourceInvestmentId: "shot-suggested",
      code: "CDB-1",
      name: "CDB Banco Inter 100% CDI",
      type: "FIXED_INCOME",
      subtype: "CDB",
      balanceCents: 250_000,
      mappingStatus: "suggested",
      suggestedAssetClass: "CDI",
    },
    {
      sourceInvestmentId: "shot-pending",
      code: "COE-1",
      name: "COE Autocall 2028",
      type: "COE",
      subtype: null,
      balanceCents: 100_000,
      mappingStatus: "pending",
    },
    {
      sourceInvestmentId: "shot-mapped",
      code: "BOVA11",
      name: "BOVA11",
      type: "ETF",
      subtype: null,
      balanceCents: 150_000,
      mappingStatus: "mapped",
      assetClass: "IBOV",
    },
    {
      sourceInvestmentId: "shot-outside",
      code: "HGLG11",
      name: "CSHG Logística FII",
      type: "EQUITY",
      subtype: "REAL_ESTATE_FUND",
      balanceCents: 80_000,
      mappingStatus: "outside_strategy",
      mappingSource: "manual",
    },
  ]);

  await page.goto("/carteira/mapeamento");
  await expect(
    page.getByRole("heading", { name: "Revisão de mapeamento" }),
  ).toBeVisible();
  await expect(page.getByText("CDB Banco Inter 100% CDI")).toBeVisible();
  await shot(page, testInfo, "revisao-mapeamento", "padrao");
});

test("revisao-mapeamento vazio", async ({ page }, testInfo) => {
  await page.goto("/carteira/mapeamento");
  await expect(
    page.getByText(/Nenhum investimento sincronizado via Open Finance/),
  ).toBeVisible();
  await shot(page, testInfo, "revisao-mapeamento", "vazio");
});
