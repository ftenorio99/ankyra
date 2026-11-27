import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers/auth";
import {
  countLessonReads,
  removeLessonReads,
  seedLessonReads,
} from "./helpers/lesson-reads";
import { LESSON_SLUGS } from "./helpers/lessons";
import { clearSignInRateLimit } from "./helpers/rate-limit";

async function enter(page: Page) {
  await clearSignInRateLimit();
  await signIn(page);
}

test.beforeEach(async () => {
  await removeLessonReads();
});

test.afterAll(async () => {
  await removeLessonReads();
});

test("quiz: fluxo completo de 3 perguntas e nova rodada (SPEC-80 CA10)", async ({
  page,
}) => {
  await enter(page);
  await seedLessonReads(LESSON_SLUGS.slice(0, 2));

  await page.goto("/aprender");
  await page.getByRole("link", { name: "Quiz" }).click();
  await expect(page).toHaveURL("/aprender/quiz");
  await expect(page).toHaveTitle("Quiz de revisão · Ankyra");

  for (let step = 1; step <= 3; step++) {
    await expect(
      page.getByText(new RegExp(`Pergunta ${step} de 3`)),
    ).toBeVisible();
    const options = page
      .getByRole("group", { name: "Opções de resposta" })
      .getByRole("button");
    await options.first().click();
    await expect(
      page.getByText(/^(Correta\.|Incorreta\. A resposta certa é: )/),
    ).toBeVisible();
    await page
      .getByRole("button", {
        name: step === 3 ? "Ver resultado" : "Próxima pergunta",
      })
      .click();
  }

  const scoreText = await page
    .getByText(/^[0-3] de 3 respostas certas\.$/)
    .textContent();
  expect(scoreText).toMatch(/^[0-3] de 3 respostas certas\.$/);

  await page.getByRole("button", { name: "Nova rodada" }).click();
  await expect(page.getByText(/Pergunta 1 de 3/)).toBeVisible();
});

test("quiz: sem lições lidas mostra orientação e link para Aprender (SPEC-80 CA11)", async ({
  page,
}) => {
  await enter(page);
  await page.goto("/aprender/quiz");

  await expect(
    page.getByText("Marque uma lição como lida para ver as perguntas."),
  ).toBeVisible();
  await expect(
    page.getByRole("group", { name: "Opções de resposta" }),
  ).toHaveCount(0);
  await page.getByRole("link", { name: "Voltar para Aprender" }).click();
  await expect(page).toHaveURL("/aprender");
});

test("quiz: sem sessão redireciona para /entrar sem mostrar perguntas (SPEC-80 CA12)", async ({
  page,
}) => {
  await page.goto("/aprender/quiz");
  await expect(page).toHaveURL(/\/entrar/);
  await expect(page.getByText("Quiz de revisão")).toHaveCount(0);
  await expect(
    page.getByRole("group", { name: "Opções de resposta" }),
  ).toHaveCount(0);
});

test("quiz: entrada inválida na URL não executa script nem grava no banco (SPEC-80 CA13)", async ({
  page,
}) => {
  await enter(page);
  await seedLessonReads(LESSON_SLUGS.slice(0, 1));
  const before = await countLessonReads();

  const dialogs: string[] = [];
  page.on("dialog", (dialog) => {
    dialogs.push(dialog.message());
    void dialog.dismiss();
  });

  await page.goto("/aprender/quiz?rodada=%3Cscript%3Ealert(1)%3C%2Fscript%3E");
  await expect(page.getByText(/Pergunta 1 de 3/)).toBeVisible();
  expect(dialogs).toEqual([]);
  expect(await countLessonReads()).toBe(before);
});
