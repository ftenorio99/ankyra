import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers/auth";
import { removeFocusSurvey, seedFocusSurvey } from "./helpers/focus";
import { removeIndicators, seedIndicators } from "./helpers/indicators";
import { clearSignInRateLimit } from "./helpers/rate-limit";
import {
  removeSelicToday,
  seedSelicToday,
  todayCivilDate,
} from "./helpers/selic";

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
  await removeFocusSurvey();
  await removeIndicators();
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

test("sinais: os dois números do Focus e a data da pesquisa, nos dois temas (SPEC-55 CA7)", async ({
  page,
}) => {
  await clearSignInRateLimit();
  await signIn(page);
  await seedFocusSurvey();
  await page.goto("/sinais");

  const [year, month, day] = todayCivilDate().split("-").map(Number) as [
    number,
    number,
    number,
  ];
  const months = "jan fev mar abr mai jun jul ago set out nov dez".split(" ");
  const note = `Pesquisa Focus de ${day} de ${months[month - 1]} ${year}. É só um termômetro.`;

  for (const theme of ["light", "dark"] as const) {
    await test.step(`tema ${theme}`, async () => {
      await setTheme(page, theme);
      expect(
        await page.evaluate(
          () => getComputedStyle(document.body).backgroundColor,
        ),
      ).toBe(BACKGROUND[theme]);
      await expect(
        page.getByText("Selic na próxima reunião").locator(".."),
      ).toContainText("13,75%");
      await expect(
        page.getByText("Selic em cerca de 12 meses").locator(".."),
      ).toContainText("11,125%");
      await expect(page.getByText(note)).toBeVisible();
    });
  }
});

test("sinais: câmbio e inflação com o mês de cada dado, nos dois temas (SPEC-58 CA10)", async ({
  page,
}) => {
  await clearSignInRateLimit();
  await signIn(page);
  await seedIndicators();
  await page.goto("/sinais");

  for (const theme of ["light", "dark"] as const) {
    await test.step(`tema ${theme}`, async () => {
      await setTheme(page, theme);
      expect(
        await page.evaluate(
          () => getComputedStyle(document.body).backgroundColor,
        ),
      ).toBe(BACKGROUND[theme]);
      // Depois de recarregar, a tela de carregando ainda pode estar no ar.
      await expect(
        page.getByRole("heading", { name: "Câmbio e inflação" }),
      ).toBeVisible();
      const headings = await page
        .getByRole("heading", { level: 2 })
        .allTextContents();
      expect(headings.indexOf("Câmbio e inflação")).toBe(
        headings.indexOf("O que o mercado espera") + 1,
      );
      const usd = page.getByText("Dólar, PTAX de fim de mês").locator("..");
      await expect(usd).toContainText("R$ 5,44");
      await expect(usd).toContainText("Dado de outubro de 2026.");
      const ipca = page.getByText("IPCA em 12 meses").locator("..");
      await expect(ipca).toContainText("4,58%");
      await expect(ipca).toContainText("Dado de setembro de 2026.");
      await expect(
        page.getByText(
          "Câmbio e inflação são só contexto. Não mudam a carteira.",
        ),
      ).toBeVisible();
    });
  }
});

test("sinais: sem indicador gravado, as duas linhas dizem que não há dado (SPEC-58 CA11)", async ({
  page,
}) => {
  await clearSignInRateLimit();
  await signIn(page);
  await removeIndicators();
  const response = await page.goto("/sinais");
  expect(response?.ok()).toBe(true);
  for (const label of ["Dólar, PTAX de fim de mês", "IPCA em 12 meses"]) {
    await expect(page.getByText(label).locator("..")).toContainText(
      "sem dado gravado",
    );
  }
  await expect(page.getByText(/^Dado de /)).toHaveCount(0);
  // O resto da tela continua: a seção da regra aparece com ou sem a Selic em dia.
  await expect(page.getByRole("heading", { name: "A regra" })).toBeVisible();
});

test("sinais: sem sessão, redireciona para /entrar sem mostrar o termômetro (SPEC-58 CA16)", async ({
  page,
}) => {
  await page.goto("/sinais");
  await expect(page).toHaveURL(/\/entrar/);
  await expect(page.getByText("Câmbio e inflação")).toHaveCount(0);
});
