import { resolve } from "node:path";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { signIn } from "../helpers/auth";
import { removeLessonReads, seedLessonReads } from "../helpers/lesson-reads";
import { FIRST_LESSON_PATH, LESSON_SLUGS } from "../helpers/lessons";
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
  await removeLessonReads();
  await clearSignInRateLimit();
  await signIn(page);
});

test.afterAll(async () => {
  await removeLessonReads();
});

test("aprender padrao", async ({ page }, testInfo) => {
  await seedLessonReads(LESSON_SLUGS.slice(0, 2));
  await page.goto("/aprender");
  await expect(page.getByText("2 de 8 lições lidas.")).toBeVisible();
  await shot(page, testInfo, "aprender", "padrao");
});

test("aprender nenhuma-lida", async ({ page }, testInfo) => {
  await page.goto("/aprender");
  await expect(page.getByText("0 de 8 lições lidas.")).toBeVisible();
  await shot(page, testInfo, "aprender", "nenhuma-lida");
});

test("licao padrao", async ({ page }, testInfo) => {
  await page.goto(FIRST_LESSON_PATH);
  await expect(page.getByText("Não lida.", { exact: true })).toBeVisible();
  await shot(page, testInfo, "licao", "padrao");
});

test("licao lida", async ({ page }, testInfo) => {
  await seedLessonReads(LESSON_SLUGS.slice(0, 1));
  await page.goto(FIRST_LESSON_PATH);
  await expect(page.getByText("Lida.", { exact: true })).toBeVisible();
  await shot(page, testInfo, "licao", "lida");
});
