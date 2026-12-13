import { resolve } from "node:path";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { E2E_USER, signIn } from "../helpers/auth";
import { removeMonthCloses } from "../helpers/month-closes";
import {
  clearOpenFinanceAccounts,
  seedOpenFinanceAccounts,
} from "../helpers/open-finance";
import { clearSignInRateLimit } from "../helpers/rate-limit";
import { removeSelicToday, seedSelicToday } from "../helpers/selic";

/** Capturas do aporte sugerido pelo saldo e da reserva no Perfil (SPEC-114). */

const DAY = 24 * 60 * 60 * 1000;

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

async function seedAccount(balanceCents: number, observedAt: Date) {
  await seedOpenFinanceAccounts(
    E2E_USER.email,
    [{ sourceAccountId: "shot-plan", balanceCents }],
    observedAt,
  );
}

async function setReserve(page: Page, reserveCents: number) {
  const response = await page.request.patch("/api/preferencias", {
    data: { reserveCents },
  });
  expect(response.ok()).toBe(true);
}

test.beforeEach(async ({ page }) => {
  await clearSignInRateLimit();
  await clearOpenFinanceAccounts(E2E_USER.email);
  await removeMonthCloses();
  await signIn(page);
  await seedSelicToday();
  const saved = await page.request.put("/api/posicoes", {
    data: {
      positions: [
        { code: "BOVA11", valueCents: 100_000, mapping: "automatic" },
        { code: "LCI Banco X", valueCents: 300_000, mapping: "automatic" },
      ],
    },
  });
  expect(saved.ok()).toBe(true);
});

test.afterEach(async ({ page }) => {
  await setReserve(page, 0);
  await page.request.put("/api/posicoes", { data: { positions: [] } });
  await clearOpenFinanceAccounts(E2E_USER.email);
  await removeSelicToday();
});

test("aporte-sugerido padrao e usado", async ({ page }, testInfo) => {
  await seedAccount(800_000, new Date(Date.now() - DAY));
  await setReserve(page, 200_000);
  await page.goto("/plano");
  await expect(
    page.getByText(/^Sugerido pelo saldo: R\$ 6\.000/),
  ).toBeVisible();
  await expect(page.getByLabel("Quanto você vai aplicar?")).toHaveValue(
    "5.000,00",
  );
  await shot(page, testInfo, "aporte-sugerido", "padrao");

  await page.getByRole("button", { name: "Usar R$ 6.000 como aporte" }).click();
  await expect(page.getByLabel("Quanto você vai aplicar?")).toHaveValue(
    "6.000,00",
  );
  const orders = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Ordens" }) });
  await expect(orders).not.toContainText("—");
  await shot(page, testInfo, "aporte-sugerido", "usado");
});

test("aporte-sugerido zero", async ({ page }, testInfo) => {
  await seedAccount(150_000, new Date(Date.now() - DAY));
  await setReserve(page, 200_000);
  await page.goto("/plano");
  await expect(page.getByText(/^Sugerido pelo saldo: R\$ 0/)).toBeVisible();
  await shot(page, testInfo, "aporte-sugerido", "zero");
});

test("aporte-sugerido antigo", async ({ page }, testInfo) => {
  await seedAccount(800_000, new Date(Date.now() - 10 * DAY));
  await page.goto("/plano");
  await expect(
    page.getByText(/^Sem sugestão pelo saldo: o caixa foi sincronizado em/),
  ).toBeVisible();
  await shot(page, testInfo, "aporte-sugerido", "antigo");
});

test("aporte-sugerido sem-contas", async ({ page }, testInfo) => {
  await seedOpenFinanceAccounts(E2E_USER.email, [], new Date());
  await page.goto("/plano");
  await expect(
    page.getByText(
      "Sem sugestão pelo saldo: nenhuma conta de depósito sincronizada.",
    ),
  ).toBeVisible();
  await shot(page, testInfo, "aporte-sugerido", "sem-contas");
});

test("perfil-reserva padrao", async ({ page }, testInfo) => {
  await page.goto("/perfil");
  await expect(page.getByLabel(/Reserva/)).toHaveValue("0,00");
  await shot(page, testInfo, "perfil-reserva", "padrao");
});
