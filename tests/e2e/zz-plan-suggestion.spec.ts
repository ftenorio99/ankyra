import { expect, test, type Page } from "@playwright/test";
import { E2E_USER, signIn } from "./helpers/auth";
import { removeMonthCloses } from "./helpers/month-closes";
import {
  clearOpenFinanceAccounts,
  seedOpenFinanceAccounts,
} from "./helpers/open-finance";
import { clearSignInRateLimit } from "./helpers/rate-limit";
import { removeSelicToday, seedSelicToday } from "./helpers/selic";

/**
 * Aporte sugerido pelo saldo na tela Plano (SPEC-114, CA12 a CA14), com a conta
 * semeada no banco do e2e e a reserva gravada pela rota de preferências.
 */

const DAY = 24 * 60 * 60 * 1000;

async function seedPlan(page: Page) {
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
}

async function setReserve(page: Page, reserveCents: number) {
  const response = await page.request.patch("/api/preferencias", {
    data: { reserveCents },
  });
  expect(response.ok()).toBe(true);
}

// Devolve a base como estava: sem contas, posições, Selic de hoje, fechamentos
// e com a reserva em 0.
test.afterEach(async ({ page }) => {
  await setReserve(page, 0);
  await page.request.put("/api/posicoes", { data: { positions: [] } });
  await clearOpenFinanceAccounts(E2E_USER.email);
  await removeSelicToday();
  await removeMonthCloses();
});

test("plano: aporte sugerido pelo saldo, 'Usar', digitação e fechamento (SPEC-114 CA12–CA14)", async ({
  page,
}) => {
  await clearSignInRateLimit();
  await signIn(page);
  await seedPlan(page);
  const field = page.getByLabel("Quanto você vai aplicar?");
  const orders = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Ordens" }) });

  await test.step("sem conexão, o Plano não tem a linha da sugestão (CA14)", async () => {
    await page.goto("/plano");
    await expect(field).toHaveValue("5.000,00");
    await expect(page.getByText(/Sugerido pelo saldo/)).toHaveCount(0);
    await expect(page.getByText(/Sem sugestão pelo saldo/)).toHaveCount(0);
  });

  await test.step("conta de R$ 8.000 e reserva de R$ 2.000: sugere R$ 6.000 e o campo fica com o aporte padrão", async () => {
    await seedOpenFinanceAccounts(
      E2E_USER.email,
      [{ sourceAccountId: "e2e-plan", balanceCents: 800_000 }],
      new Date(Date.now() - DAY),
    );
    await setReserve(page, 200_000);
    await page.goto("/plano");
    await expect(
      page.getByText(/^Sugerido pelo saldo: R\$ 6\.000/),
    ).toBeVisible();
    await expect(
      page.getByText(
        /^Caixa R\$ 8\.000 − reserva R\$ 2\.000 · obrigações não consideradas · sincronizado em \d{2}\/\d{2}/,
      ),
    ).toBeVisible();
    await expect(field).toHaveValue("5.000,00");
    await expect(orders.getByText(/Comprar · /).first()).toBeVisible();
  });

  const use = page.getByRole("button", { name: "Usar R$ 6.000 como aporte" });

  await test.step("'Usar' copia 6.000,00 e recalcula; digitar 1.000,00 mantém o valor (CA12)", async () => {
    const before = await orders.innerText();
    const recalculated = page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/plano/simular") &&
        response.request().method() === "POST",
    );
    await use.click();
    await expect(field).toHaveValue("6.000,00");
    const body = (await recalculated).request().postDataJSON();
    expect(body.contributionCents).toBe(600_000);
    await expect(orders).not.toContainText("—");
    await expect(orders).not.toHaveText(before);

    await field.fill("1.000,00");
    await expect(orders).not.toContainText("—");
    await page.waitForTimeout(600);
    await expect(field).toHaveValue("1.000,00");
  });

  await test.step("'Usar' de novo e concluir grava o aporte de R$ 6.000,00 (CA13)", async () => {
    await use.click();
    await expect(field).toHaveValue("6.000,00");
    await expect(orders).not.toContainText("—");
    const concluir = page.getByRole("button", { name: "Concluir o mês" });
    for (const box of await page.getByRole("checkbox").all()) {
      await box.check();
    }
    await expect(concluir).toBeEnabled();
    await concluir.click();
    await expect(page.getByText("Mês concluído.")).toBeVisible();
    await expect(page.getByText("Aporte: R$ 6.000,00")).toBeVisible();
    await removeMonthCloses();
  });

  await test.step("com a conta de 10 dias atrás, aparece o motivo, sem 'Usar' (RN-26)", async () => {
    await seedOpenFinanceAccounts(
      E2E_USER.email,
      [{ sourceAccountId: "e2e-plan", balanceCents: 800_000 }],
      new Date(Date.now() - 10 * DAY),
    );
    await page.goto("/plano");
    await expect(
      page.getByText(
        /^Sem sugestão pelo saldo: o caixa foi sincronizado em \d{2}\/\d{2}(\/\d{4})?, há mais de 7 dias\.$/,
      ),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: /^Usar/ })).toHaveCount(0);
    await expect(field).toHaveValue("5.000,00");
  });
});
