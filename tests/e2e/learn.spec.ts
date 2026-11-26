import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers/auth";
import {
  countLessonReads,
  removeLessonReads,
  seedLessonReads,
} from "./helpers/lesson-reads";
import { FIRST_LESSON_PATH, LESSON_SLUGS } from "./helpers/lessons";
import { clearSignInRateLimit } from "./helpers/rate-limit";

const TITLE = "O desafio do investidor brasileiro";
const READ_API = `/api${FIRST_LESSON_PATH}/lida`;

async function enter(page: Page) {
  // Os arquivos anteriores já entraram: zera o limite de tentativas antes de entrar.
  await clearSignInRateLimit();
  await signIn(page);
}

const firstRow = (page: Page) =>
  page.getByRole("listitem").filter({ hasText: `1 · ${TITLE}` });

test.beforeEach(async () => {
  await removeLessonReads();
});

// Devolve a base como estava para os outros arquivos do e2e.
test.afterAll(async () => {
  await removeLessonReads();
});

test("aprender: ler, marcar, desmarcar e o estado persiste (SPEC-78 CA10)", async ({
  page,
}) => {
  await enter(page);
  await page.goto("/aprender");
  await expect(page).toHaveTitle("Aprender · Ankyra");
  await expect(page.getByText("0 de 8 lições lidas.")).toBeVisible();
  await expect(page.getByText("valores de exemplo")).toHaveCount(0);

  await page.getByRole("link", { name: `1 · ${TITLE}` }).click();
  await expect(page).toHaveURL(FIRST_LESSON_PATH);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(TITLE);
  await expect(page.getByText("Lição 1 de 8")).toBeVisible();
  await expect(page.getByText("Não lida.", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Marcar como lida" }).click();
  await expect(page.getByText("Lida.", { exact: true })).toBeVisible();

  await page.getByRole("link", { name: "Voltar para Aprender" }).click();
  await expect(page.getByText("1 de 8 lições lidas.")).toBeVisible();
  await expect(firstRow(page).getByText("lida", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText("1 de 8 lições lidas.")).toBeVisible();

  await page.getByRole("link", { name: `1 · ${TITLE}` }).click();
  await expect(page).toHaveURL(FIRST_LESSON_PATH);
  await page.reload();
  await expect(page.getByText("Lida.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Desmarcar" }).click();
  await expect(page.getByText("Não lida.", { exact: true })).toBeVisible();

  await page.getByRole("link", { name: "Voltar para Aprender" }).click();
  await expect(page.getByText("0 de 8 lições lidas.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("0 de 8 lições lidas.")).toBeVisible();
});

test("aprender: com as oito lidas, só a frase e a barra cheia (SPEC-78 CA11)", async ({
  page,
}) => {
  await enter(page);
  await seedLessonReads(LESSON_SLUGS);
  await page.goto("/aprender");

  const opening = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { level: 1 }) });
  await expect(opening).toHaveText("Aprender8 de 8 lições lidas.");
  const bar = page.getByRole("img", { name: "8 de 8 lições lidas." });
  const [barWidth, fillWidth] = await bar.evaluate((element) => [
    element.getBoundingClientRect().width,
    element.firstElementChild!.getBoundingClientRect().width,
  ]);
  expect(barWidth).toBeGreaterThan(0);
  expect(fillWidth).toBe(barWidth);
  await expect(page.getByText("não lida", { exact: true })).toHaveCount(0);
});

test("aprender: slug e corpo inválidos não gravam nada (SPEC-78 CA12)", async ({
  page,
}) => {
  await enter(page);
  const dialogs: string[] = [];
  page.on("dialog", (dialog) => {
    dialogs.push(dialog.message());
    void dialog.dismiss();
  });

  for (const path of [
    "/aprender/09-nao-existe",
    "/aprender/%3Cscript%3Ealert(1)%3C%2Fscript%3E",
  ]) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(404);
    await expect(page.getByRole("button", { name: /lida/ })).toHaveCount(0);
  }
  expect(dialogs).toEqual([]);

  const unknown = await page.request.post("/api/aprender/09-nao-existe/lida", {
    data: { read: true },
  });
  expect(unknown.status()).toBe(404);
  const invalid = await page.request.post(READ_API, {
    data: { read: "<b>x</b>" },
  });
  expect(invalid.status()).toBe(422);
  expect(await countLessonReads()).toBe(0);
});

test("aprender: sem sessão não abre a lição nem grava (SPEC-78 CA13)", async ({
  page,
}) => {
  await page.goto(FIRST_LESSON_PATH);
  await expect(page).toHaveURL(/\/entrar/);
  const response = await page.request.post(READ_API, { data: { read: true } });
  expect(response.status()).toBe(401);
  expect(await countLessonReads()).toBe(0);
});

test("aprender: o duplo envio deixa uma marca só (SPEC-78 CA14)", async ({
  page,
}) => {
  await enter(page);
  const responses = await Promise.all(
    [1, 2].map(() => page.request.post(READ_API, { data: { read: true } })),
  );
  expect(responses.map((response) => response.status())).toEqual([200, 200]);
  expect(await countLessonReads()).toBe(1);

  await removeLessonReads();
  await page.goto(FIRST_LESSON_PATH);
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let requests = 0;
  await page.route("**/api/aprender/*/lida", async (route) => {
    requests++;
    await held;
    await route.continue();
  });

  const button = page.getByRole("button", { name: "Marcar como lida" });
  await button.dblclick();
  await expect(button).toBeDisabled();
  release();
  await expect(page.getByText("Lida.", { exact: true })).toBeVisible();
  expect(requests).toBe(1);
  expect(await countLessonReads()).toBe(1);
});
