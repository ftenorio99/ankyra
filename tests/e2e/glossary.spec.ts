import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers/auth";
import { clearSignInRateLimit } from "./helpers/rate-limit";

const FILE = readFileSync(
  resolve(__dirname, "../../docs/dominio/glossario.md"),
  "utf8",
);
const TOTAL = (FILE.split("## Nomes em inglês no código")[0] ?? "")
  .split("\n")
  .filter((line) => line.startsWith("| **")).length;

async function enter(page: Page) {
  // Os arquivos anteriores já entraram: zera o limite de tentativas antes de entrar.
  await clearSignInRateLimit();
  await signIn(page);
}

const search = (page: Page) => page.getByLabel("Buscar no glossário");

test("glossário: abrir, buscar, sem resultado, limpar e voltar (SPEC-79 CA8)", async ({
  page,
}) => {
  await enter(page);
  await page.goto("/aprender");
  await page.getByRole("link", { name: "Glossário" }).click();
  await expect(page).toHaveURL("/aprender/glossario");
  await expect(page).toHaveTitle("Glossário · Ankyra");
  await expect(
    page.getByRole("heading", { level: 1, name: "Glossário" }),
  ).toBeVisible();
  await expect(page.getByRole("term")).toHaveCount(TOTAL);
  await expect(page.getByText(`${TOTAL} termos.`)).toBeVisible();

  await search(page).fill("selic");
  const found = await page.getByRole("term").count();
  expect(found).toBeGreaterThan(0);
  expect(found).toBeLessThan(TOTAL);
  await expect(
    page.getByText(
      found === 1 ? "1 termo encontrado." : `${found} termos encontrados.`,
    ),
  ).toBeVisible();

  await search(page).fill("xyzw");
  await expect(page.getByText("Nenhum termo encontrado.")).toBeVisible();
  await expect(page.getByRole("term")).toHaveCount(0);

  await search(page).fill("");
  await expect(page.getByRole("term")).toHaveCount(TOTAL);

  await page.getByRole("main").getByRole("link", { name: "Aprender" }).click();
  await expect(page).toHaveURL("/aprender");
});

test("glossário: entrada maliciosa não executa nada (SPEC-79 CA9)", async ({
  page,
}) => {
  await enter(page);
  let dialogs = 0;
  page.on("dialog", async (dialog) => {
    dialogs++;
    await dialog.dismiss();
  });
  await page.goto("/aprender/glossario");
  const scripts = await page.locator("dl script").count();
  const images = await page.locator("dl img").count();
  for (const text of [
    "<script>alert(1)</script>",
    "<img src=x onerror=alert(1)>",
  ]) {
    await search(page).fill(text);
    await expect(page.getByText("Nenhum termo encontrado.")).toBeVisible();
    await expect(page.getByRole("term")).toHaveCount(0);
  }
  await page.waitForTimeout(300);
  expect(dialogs).toBe(0);
  await expect(page.locator("dl script")).toHaveCount(scripts);
  await expect(page.locator("dl img")).toHaveCount(images);
});

test("glossário: sem sessão vai para /entrar, sem mostrar termos (SPEC-79 CA10)", async ({
  page,
}) => {
  await page.goto("/aprender/glossario");
  await expect(page).toHaveURL(/\/entrar/);
  await expect(page.getByText("Carteira Âncora")).toHaveCount(0);
  await expect(page.getByLabel("Buscar no glossário")).toHaveCount(0);
});
