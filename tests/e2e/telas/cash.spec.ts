import { resolve } from "node:path";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { E2E_USER, signIn } from "../helpers/auth";
import {
  clearOpenFinanceAccounts,
  seedOpenFinanceAccounts,
  setAccountsStatus,
} from "../helpers/open-finance";
import { clearSignInRateLimit } from "../helpers/rate-limit";

/** Capturas do caixa disponível na Carteira (SPEC-113). */

const DAY = 24 * 60 * 60 * 1000;

async function shot(page: Page, testInfo: TestInfo, state: string) {
  await page.screenshot({
    path: resolve(
      __dirname,
      `../../../screenshots/caixa-disponivel--${state}--${testInfo.project.name}.png`,
    ),
    fullPage: true,
  });
}

async function seedChecking(observedAt: Date) {
  await seedOpenFinanceAccounts(
    E2E_USER.email,
    [
      { sourceAccountId: "shot-a", balanceCents: 150_000 },
      { sourceAccountId: "shot-b", balanceCents: -20_000 },
    ],
    observedAt,
  );
}

test.beforeEach(async ({ page }) => {
  await clearSignInRateLimit();
  await clearOpenFinanceAccounts(E2E_USER.email);
  await signIn(page);
});

test.afterEach(async () => {
  await clearOpenFinanceAccounts(E2E_USER.email);
});

test("caixa-disponivel padrao", async ({ page }, testInfo) => {
  await seedChecking(new Date(Date.now() - DAY));
  await page.goto("/carteira");
  await expect(page.getByText(/Caixa disponível: R\$ 1\.300,00/)).toBeVisible();
  await shot(page, testInfo, "padrao");
});

test("caixa-disponivel antigo", async ({ page }, testInfo) => {
  await seedChecking(new Date(Date.now() - 10 * DAY));
  await page.goto("/carteira");
  await expect(
    page.getByText(/Saldo antigo \(há mais de 7 dias\)\./),
  ).toBeVisible();
  await shot(page, testInfo, "antigo");
});

test("caixa-disponivel sem-contas", async ({ page }, testInfo) => {
  await seedOpenFinanceAccounts(E2E_USER.email, [], new Date(Date.now() - DAY));
  await page.goto("/carteira");
  await expect(
    page.getByText("Caixa disponível: nenhuma conta de depósito sincronizada."),
  ).toBeVisible();
  await shot(page, testInfo, "sem-contas");
});

test("caixa-disponivel precisa-autorizar", async ({ page }, testInfo) => {
  await seedChecking(new Date(Date.now() - DAY));
  await setAccountsStatus(E2E_USER.email, "not_authorized");
  await page.goto("/carteira");
  await expect(page.getByRole("button", { name: "Reautorizar" })).toBeVisible();
  await shot(page, testInfo, "precisa-autorizar");
});
