import { resolve } from "node:path";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { signIn } from "../helpers/auth";
import { clearSignInRateLimit } from "../helpers/rate-limit";
import { removeSelicToday, seedSelicToday } from "../helpers/selic";

const POSITIONS = [
  { code: "BOVA11", valueCents: 100_000, mapping: "automatic" },
  { code: "LCI Banco X", valueCents: 300_000, mapping: "automatic" },
];

/** Tela, estado, rota e se o estado tem posições (SPEC-81 CA11). */
const STATES = [
  ["hoje", "padrao", "/", true],
  ["hoje", "sem-posicoes", "/", false],
  ["carteira", "padrao", "/carteira", true],
  ["carteira", "vazio", "/carteira", false],
  ["plano", "padrao", "/plano", true],
  ["plano", "sem-posicoes", "/plano", false],
  ["sinais", "padrao", "/sinais", true],
  ["evolucao", "padrao", "/evolucao", false],
] as const;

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

async function savePositions(page: Page, positions: readonly object[]) {
  const saved = await page.request.put("/api/posicoes", {
    data: { positions },
  });
  expect(saved.ok()).toBe(true);
}

test.beforeEach(async ({ page }) => {
  await clearSignInRateLimit();
  await signIn(page);
  await seedSelicToday();
});

test.afterEach(async ({ page }) => {
  await savePositions(page, []);
  await removeSelicToday();
});

for (const [screen, state, path, withPositions] of STATES) {
  test(`${screen} ${state}`, async ({ page }, testInfo) => {
    await savePositions(page, withPositions ? POSITIONS : []);
    await page.goto(path);
    await expect(page.getByRole("link", { name: /^Por quê\?/ })).toBeVisible();
    await shot(page, testInfo, screen, state);
  });
}
