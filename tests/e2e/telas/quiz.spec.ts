import { resolve } from "node:path";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { signIn } from "../helpers/auth";
import { removeLessonReads, seedLessonReads } from "../helpers/lesson-reads";
import { LESSON_SLUGS } from "../helpers/lessons";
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

test("quiz padrao", async ({ page }, testInfo) => {
  await seedLessonReads(LESSON_SLUGS.slice(0, 2));
  await page.goto("/aprender/quiz");
  await expect(page.getByText(/Pergunta 1 de 3/)).toBeVisible();
  await shot(page, testInfo, "quiz", "padrao");
});

test("quiz resposta", async ({ page }, testInfo) => {
  await seedLessonReads(LESSON_SLUGS.slice(0, 2));
  await page.goto("/aprender/quiz");
  await expect(page.getByText(/Pergunta 1 de 3/)).toBeVisible();
  await page
    .getByRole("group", { name: "Opções de resposta" })
    .getByRole("button")
    .first()
    .click();
  await expect(
    page.getByText(/^(Correta\.|Incorreta\. A resposta certa é: )/),
  ).toBeVisible();
  await shot(page, testInfo, "quiz", "resposta");
});

test("quiz resultado", async ({ page }, testInfo) => {
  await seedLessonReads(LESSON_SLUGS.slice(0, 2));
  await page.goto("/aprender/quiz");
  for (let step = 1; step <= 3; step++) {
    await expect(
      page.getByText(new RegExp(`Pergunta ${step} de 3`)),
    ).toBeVisible();
    await page
      .getByRole("group", { name: "Opções de resposta" })
      .getByRole("button")
      .first()
      .click();
    await page
      .getByRole("button", {
        name: step === 3 ? "Ver resultado" : "Próxima pergunta",
      })
      .click();
  }
  await expect(page.getByText(/^[0-3] de 3 respostas certas\.$/)).toBeVisible();
  await shot(page, testInfo, "quiz", "resultado");
});

test("quiz sem-licoes", async ({ page }, testInfo) => {
  await page.goto("/aprender/quiz");
  await expect(
    page.getByText("Marque uma lição como lida para ver as perguntas."),
  ).toBeVisible();
  await shot(page, testInfo, "quiz", "sem-licoes");
});
