import { resolve } from "node:path";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { E2E_USER, signIn } from "../helpers/auth";
import {
  clearOpenFinanceInvestments,
  clearWebhookEvents,
  seedOpenFinanceInvestments,
  seedWebhookEvents,
} from "../helpers/open-finance";
import { clearSignInRateLimit } from "../helpers/rate-limit";

const ITEM_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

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
  await clearWebhookEvents();
  await clearOpenFinanceInvestments(E2E_USER.email);
  await signIn(page);
});

test.afterEach(async () => {
  await clearWebhookEvents();
  await clearOpenFinanceInvestments(E2E_USER.email);
});

test("eventos-open-finance padrao", async ({ page }, testInfo) => {
  await seedOpenFinanceInvestments(E2E_USER.email, [], ITEM_ID);
  await seedWebhookEvents([
    {
      eventId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
      itemId: ITEM_ID,
      status: "processed",
      receivedAt: new Date("2026-12-13T17:05:00.000Z"),
    },
    {
      eventId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
      itemId: ITEM_ID,
      status: "failed",
      attempts: 2,
      lastError: "provider-error",
      receivedAt: new Date("2026-12-13T16:40:00.000Z"),
    },
  ]);

  await page.goto("/perfil/eventos");
  await expect(
    page.getByRole("heading", { name: "Eventos do Open Finance" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Reprocessar" })).toBeVisible();
  await shot(page, testInfo, "eventos-open-finance", "padrao");
});

test("eventos-open-finance vazio", async ({ page }, testInfo) => {
  await page.goto("/perfil/eventos");
  await expect(page.getByText("Nenhum evento recebido.")).toBeVisible();
  await shot(page, testInfo, "eventos-open-finance", "vazio");
});
