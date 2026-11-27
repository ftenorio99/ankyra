import { resolve } from "node:path";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { signIn } from "../helpers/auth";
import { clearSignInRateLimit } from "../helpers/rate-limit";

/** Grava `screenshots/<tela>--<estado>--<dispositivo>.png`, na raiz do projeto. */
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
  await signIn(page);
});

test("glossario padrao", async ({ page }, testInfo) => {
  await page.goto("/aprender/glossario");
  await expect(page.getByLabel("Buscar no glossário")).toBeVisible();
  await shot(page, testInfo, "glossario", "padrao");
});

test("glossario busca", async ({ page }, testInfo) => {
  await page.goto("/aprender/glossario");
  await page.getByLabel("Buscar no glossário").fill("selic");
  await expect(page.getByText(/termos? encontrados?\./)).toBeVisible();
  await shot(page, testInfo, "glossario", "busca");
});

test("glossario sem-resultado", async ({ page }, testInfo) => {
  await page.goto("/aprender/glossario");
  await page.getByLabel("Buscar no glossário").fill("xyzw");
  await expect(page.getByText("Nenhum termo encontrado.")).toBeVisible();
  await shot(page, testInfo, "glossario", "sem-resultado");
});
