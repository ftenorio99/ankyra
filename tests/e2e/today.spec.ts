import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers/auth";
import { clearSignInRateLimit } from "./helpers/rate-limit";
import { removeSelicToday, seedSelicToday } from "./helpers/selic";

// --background dos dois temas (DESIGN.md).
const BACKGROUND = { light: "rgb(255, 255, 255)", dark: "rgb(18, 18, 18)" };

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

test("hoje: sem posições pede o cadastro; com posições, patrimônio, blocos e uma frase de plano (CA15)", async ({
  page,
}) => {
  // Os arquivos anteriores já entraram: zera o limite de tentativas antes de entrar.
  await clearSignInRateLimit();
  await signIn(page);
  await seedSelicToday();
  // Outros arquivos deixam posições na base: o teste começa sem nenhuma.
  await page.request.put("/api/posicoes", { data: { positions: [] } });

  await test.step("sem posições, a frase pede o cadastro e o link leva à carteira", async () => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Informe suas posições para começar.",
      }),
    ).toBeVisible();
    await page.getByRole("link", { name: /Informar posições/ }).click();
    await expect(page).toHaveURL("/carteira/posicoes");
  });

  await test.step("com posições, mostra o patrimônio, as quatro barras e uma frase de plano", async () => {
    const saved = await page.request.put("/api/posicoes", {
      data: {
        positions: [
          { code: "BOVA11", valueCents: 100_000, mapping: "automatic" },
          { code: "LCI Banco X", valueCents: 300_000, mapping: "automatic" },
        ],
      },
    });
    expect(saved.ok()).toBe(true);

    await page.goto("/");
    await expect(page.getByText("R$ 4.000,00")).toBeVisible();
    const blocks = page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: "Blocos" }) });
    await expect(blocks.getByRole("img")).toHaveCount(4);
    await expect(page.getByText("valores de exemplo")).toHaveCount(0);
    // A Selic cobre `fim`: a frase é de plano, não de bloqueio de juros ou de posições.
    await expect(page.getByRole("heading", { level: 1 })).not.toHaveText(
      /Informe suas posições|Juros desatualizados/,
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

test("hoje: sem a Selic cobrindo o fim do mês, mostra Juros desatualizados sem ação e o plano não simula (RN-23, F4)", async ({
  page,
}) => {
  await clearSignInRateLimit();
  await signIn(page);
  // Sem `seedSelicToday`: a série não cobre `fim`.
  await removeSelicToday();
  const saved = await page.request.put("/api/posicoes", {
    data: {
      positions: [
        { code: "BOVA11", valueCents: 100_000, mapping: "automatic" },
        { code: "LCI Banco X", valueCents: 300_000, mapping: "automatic" },
      ],
    },
  });
  expect(saved.ok()).toBe(true);

  await page.goto("/");
  await expect(
    page.getByRole("heading", { level: 1, name: "Juros desatualizados." }),
  ).toBeVisible();
  await expect(
    page.getByText(/O plano volta quando a série da Selic/),
  ).toBeVisible();
  await expect(
    page.locator("main").getByRole("link", { name: /plano|Plano/ }),
  ).toHaveCount(0);

  await page.goto("/plano");
  await expect(page.getByLabel("Quanto você vai aplicar?")).toHaveCount(0);
});
