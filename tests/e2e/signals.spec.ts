import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers/auth";
import { clearSignInRateLimit } from "./helpers/rate-limit";
import { removeSelicToday, seedSelicToday } from "./helpers/selic";

// --bg dos dois temas (DESIGN.md).
const BACKGROUND = { light: "rgb(255, 255, 255)", dark: "rgb(15, 17, 19)" };

async function setTheme(page: Page, value: "dark" | "light") {
  const { hostname } = new URL(page.url());
  await page
    .context()
    .addCookies([{ name: "theme", value, domain: hostname, path: "/" }]);
  await page.reload();
}

// Devolve a base como estava para os outros arquivos do e2e.
test.afterEach(async ({ page }) => {
  await page.request.put("/api/posicoes", { data: { positions: [] } });
  await removeSelicToday();
});

test("sinais: conclusão real, simulação com o valor em reais e volta ao sinal atual (CA15)", async ({
  page,
}) => {
  // Os arquivos anteriores já entraram: zera o limite de tentativas antes de entrar.
  await clearSignInRateLimit();
  await signIn(page);
  await seedSelicToday();
  // Outros arquivos deixam posições na base: a tela começa com as desta história.
  const saved = await page.request.put("/api/posicoes", {
    data: {
      positions: [
        // BOVA11 é do bloco Brasil (IBOV): a simulação mostra o valor a mover.
        { code: "BOVA11", valueCents: 100_000, mapping: "automatic" },
        { code: "LCI Banco X", valueCents: 300_000, mapping: "automatic" },
      ],
    },
  });
  expect(saved.ok()).toBe(true);

  await page.goto("/sinais");
  await expect(page).toHaveTitle("Sinais · Ankyra");
  await expect(page.getByText("valores de exemplo")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Nada a fazer. O bloco Brasil fica.",
  );

  await test.step("a simulação mostra o valor em reais para a Âncora e volta ao sinal atual", async () => {
    await page.getByRole("button", { name: /E se o Copom subir em/ }).click();
    await expect(page.getByText("Simulação", { exact: true })).toBeVisible();
    await expect(
      page.getByText(
        "Iriam R$ 1.000,00 do bloco Brasil para a Âncora, pelos valores atuais das suas posições.",
      ),
    ).toBeVisible();
    await expect(
      page.getByText("É uma simulação. Nada foi gravado."),
    ).toBeVisible();
    await page.getByRole("button", { name: "Voltar ao sinal atual" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Nada a fazer. O bloco Brasil fica.",
    );
  });

  for (const theme of ["light", "dark"] as const) {
    await test.step(`tema ${theme}`, async () => {
      await setTheme(page, theme);
      expect(
        await page.evaluate(
          () => getComputedStyle(document.body).backgroundColor,
        ),
      ).toBe(BACKGROUND[theme]);
    });
  }
});
