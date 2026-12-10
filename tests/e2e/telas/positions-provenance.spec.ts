import { resolve } from "node:path";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { E2E_USER, signIn } from "../helpers/auth";
import {
  clearOpenFinanceInvestments,
  seedOpenFinancePosition,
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

test("posicoes-procedencia padrao", async ({ page }, testInfo) => {
  await seedOpenFinancePosition(E2E_USER.email, {
    code: "BOVA11",
    description: "iShares Ibovespa",
    assetClass: "IBOV",
    valueCents: 150_000,
    quantity: 12,
    quantitySource: "institution",
    averagePriceCents: null,
    averagePriceSource: null,
  });
  await page.goto("/carteira/posicoes");
  await expect(page.getByText("Origem: Open Finance")).toBeVisible();
  await expect(page.getByText("Da instituição")).toBeVisible();
  await shot(page, testInfo, "posicoes-procedencia", "padrao");
});

test("posicoes-procedencia complementado", async ({ page }, testInfo) => {
  await seedOpenFinancePosition(E2E_USER.email, {
    code: "BOVA11",
    description: "iShares Ibovespa",
    assetClass: "IBOV",
    valueCents: 150_000,
    quantity: 12,
    quantitySource: "institution",
    averagePriceCents: 11_000,
    averagePriceSource: "manual",
  });
  await page.goto("/carteira/posicoes");
  await expect(page.getByText("Informado por você")).toBeVisible();
  await expect(page.getByText("Da instituição")).toBeVisible();
  await shot(page, testInfo, "posicoes-procedencia", "complementado");
});
