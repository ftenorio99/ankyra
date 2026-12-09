import { resolve } from "node:path";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { E2E_USER, signIn } from "../helpers/auth";
import {
  clearOpenFinanceInvestments,
  seedOpenFinanceInvestments,
  setConnectionLastSyncedAt,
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
  await seedOpenFinanceInvestments(E2E_USER.email, [
    {
      sourceInvestmentId: "shot-fresh-1",
      code: "BOVA11",
      name: "BOVA11",
      type: "ETF",
      subtype: null,
      balanceCents: 100_000,
      mappingStatus: "mapped",
      assetClass: "IBOV",
    },
  ]);
});

test.afterEach(async () => {
  await clearOpenFinanceInvestments(E2E_USER.email);
});

test("frescor-open-finance padrao", async ({ page }, testInfo) => {
  await setConnectionLastSyncedAt(
    E2E_USER.email,
    new Date(Date.now() - 1 * 24 * 60 * 60 * 1000),
  );
  await page.goto("/carteira");
  await expect(page.getByText(/Última sincronização:/)).toBeVisible();
  await shot(page, testInfo, "frescor-open-finance", "padrao");
});

test("frescor-open-finance desatualizado", async ({ page }, testInfo) => {
  await setConnectionLastSyncedAt(
    E2E_USER.email,
    new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
  );
  await page.goto("/carteira");
  await expect(
    page.getByText(/Sincronização desatualizada \(há mais de 7 dias\)\./),
  ).toBeVisible();
  await shot(page, testInfo, "frescor-open-finance", "desatualizado");
});
